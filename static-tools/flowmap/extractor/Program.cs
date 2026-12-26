using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

// Usage: dotnet FlowExtractor.dll <source folder> <out.json> [overrides.json]
// Static analysis only: parses source, never builds or runs it, and makes no network calls.
var root = Path.GetFullPath(args[0]);
var x = new Extractor(root, args.Length > 2 ? args[2] : null);
x.Load();
x.Run();
File.WriteAllText(args[1], x.Output().ToJsonString(new JsonSerializerOptions(JsonSerializerOptions.Default) { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));

class Proj { public string Name, Dir, File; public XDocument Xml; public List<string> Refs = new(); public bool Legacy, OldStyle; public CSharpCompilation Comp; }

class Extractor
{
    readonly string root;
    readonly List<Proj> projs = new();
    readonly Dictionary<SyntaxTree, Proj> treeProj = new();
    readonly Dictionary<SyntaxTree, SemanticModel> models = new();
    readonly Dictionary<string, List<INamedTypeSymbol>> impls = new();   // base/interface -> concrete types
    readonly Dictionary<string, string> di = new();                      // interface name -> class name
    readonly Dictionary<string, IMethodSymbol> mediator = new();         // request type -> Handle
    readonly Dictionary<string, string> ids = new();
    readonly JsonObject nodes = new(), samples = new();
    readonly JsonArray endpoints = new(), entries = new();
    readonly SortedSet<string> warnings = new();
    readonly Queue<(Action Run, string What)> work = new();

    public Extractor(string root, string overrides)
    {
        this.root = root;
        if (overrides != null && File.Exists(overrides) &&
            JsonNode.Parse(File.ReadAllText(overrides))?["implementations"] is JsonObject o)
            foreach (var kv in o) pinned[kv.Key] = kv.Value.ToString();
    }
    readonly Dictionary<string, string> pinned = new();
    readonly List<string> unrestored = new();

    // ---------- loading ----------
    static bool Skip(string p) => Regex.IsMatch(p.Replace('\\', '/'), @"/(bin|obj|node_modules|\.git|\.vs|dist|packages)/");
    static IEnumerable<string> Files(string dir, string pattern) =>
        Directory.EnumerateFiles(dir, pattern, new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true });

    public void Load()
    {
        foreach (var f in Files(root, "*.csproj").Where(f => !Skip(f)))
        {
            var text = File.ReadAllText(f);
            var name = Path.GetFileNameWithoutExtension(f);
            if (text.Contains("Microsoft.NET.Test.Sdk") || Regex.IsMatch(name, @"\.?(Unit|Integration)?Tests?$")) continue;
            var p = new Proj { Name = name, File = f, Dir = Path.GetDirectoryName(f), Xml = XDocument.Parse(text) };
            p.OldStyle = p.Xml.Root.Attribute("Sdk") == null;
            var tfms = string.Join(";", p.Xml.Descendants().Where(e => e.Name.LocalName is "TargetFramework" or "TargetFrameworks").Select(e => e.Value));
            // .NET Framework: old project format, or an SDK project that targets only net4x
            p.Legacy = p.Xml.Descendants().Any(e => e.Name.LocalName == "TargetFrameworkVersion" && e.Value.StartsWith("v")) || (tfms != "" && tfms.Split(';', StringSplitOptions.RemoveEmptyEntries).All(t => Regex.IsMatch(t.Trim(), @"^net[34]\d+$")));
            foreach (var r in p.Xml.Descendants().Where(e => e.Name.LocalName == "ProjectReference"))
                if (r.Attribute("Include")?.Value is string inc)
                    p.Refs.Add(Path.GetFullPath(Path.Combine(p.Dir, inc.Replace('\\', Path.DirectorySeparatorChar))));
            projs.Add(p);
        }
        var fw = Path.GetDirectoryName(typeof(object).Assembly.Location);
        var shared = Path.GetDirectoryName(Path.GetDirectoryName(fw));
        var asp = Path.Combine(shared, "Microsoft.AspNetCore.App");
        var baseRefs = Directory.GetFiles(fw, "*.dll").ToList();
        if (Directory.Exists(asp))
        {
            var major = Environment.Version.Major + ".";
            var d = Directory.GetDirectories(asp).Where(q => Path.GetFileName(q).StartsWith(major)).OrderBy(q => q).LastOrDefault() ?? Directory.GetDirectories(asp).LastOrDefault();
            if (d != null) baseRefs.AddRange(Directory.GetFiles(d, "*.dll"));
        }
        else warnings.Add("ASP.NET Core runtime not found; web types are matched by name only.");
        var fwRefs = baseRefs.Where(IsManaged).Select(f => (MetadataReference)MetadataReference.CreateFromFile(f)).ToList();
        foreach (var p in projs) Compile(p, fwRefs, new());
        var outside = projs.SelectMany(p => p.Refs).Distinct(StringComparer.OrdinalIgnoreCase).Where(r => Path.GetRelativePath(root, r) is var q && (q.StartsWith("..") || Path.IsPathRooted(q))).Select(Path.GetFileNameWithoutExtension).OrderBy(q => q).ToList();
        if (outside.Count > 0) warnings.Add($"{outside.Count} referenced project{(outside.Count > 1 ? "s are" : " is")} outside the scanned folder, so flows stop there: {string.Join(", ", outside)}. Point --api at a folder that contains them.");
    }

    static bool IsManaged(string f)
    {
        try { System.Reflection.AssemblyName.GetAssemblyName(f); return true; } catch { return false; }
    }

    void Compile(Proj p, List<MetadataReference> fw, HashSet<string> stack)
    {
        if (p.Comp != null || !stack.Add(p.File)) return;
        var refs = new List<MetadataReference>(fw);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        void AddProj(Proj q)
        {
            foreach (var r in q.Refs)
            {
                var d = projs.FirstOrDefault(z => string.Equals(z.File, r, StringComparison.OrdinalIgnoreCase));
                if (d == null || !seen.Add(d.File)) continue;
                Compile(d, fw, stack);
                if (d.Comp != null) refs.Add(d.Comp.ToMetadataReference());
                AddProj(d);
            }
        }
        AddProj(p);
        var pk = PackageDlls(p).Where(File.Exists).Where(IsManaged).ToList();
        refs.AddRange(pk.Select(f => MetadataReference.CreateFromFile(f)));

        var opt = new CSharpParseOptions(LanguageVersion.Preview, preprocessorSymbols: p.Legacy ? new[] { "NETFRAMEWORK", "NET48", "NET472_OR_GREATER", "NET48_OR_GREATER" } : new[] { "NET", "NETCOREAPP", "NET6_0_OR_GREATER", "NET8_0_OR_GREATER" });
        var nested = projs.Where(q => q != p && q.Dir.StartsWith(p.Dir + Path.DirectorySeparatorChar)).Select(q => q.Dir + Path.DirectorySeparatorChar).ToList();
        var src = Files(p.Dir, "*.cs").Where(f => !Skip(f) && !nested.Any(f.StartsWith)).ToList();
        // old-format projects list their files; files left on disk but not listed are not compiled
        var listed = p.Xml.Descendants().Where(e => e.Name.LocalName == "Compile" && e.Attribute("Include") != null).Select(e => e.Attribute("Include").Value).Where(v => !v.Contains('*'))
            .Select(v => Path.GetFullPath(Path.Combine(p.Dir, Uri.UnescapeDataString(v).Replace('\\', Path.DirectorySeparatorChar)))).Where(File.Exists).ToList();
        if (p.OldStyle && listed.Count > 0 && !p.Xml.Descendants().Any(e => e.Name.LocalName == "Compile" && e.Attribute("Include")?.Value.Contains('*') == true)) src = listed;
        else src = src.Union(listed).ToList();
        var trees = src
            .Select(f => CSharpSyntaxTree.ParseText(File.ReadAllText(f), opt, f)).ToList<SyntaxTree>();
        trees.Add(CSharpSyntaxTree.ParseText(GlobalUsings(p), opt, "__globals.cs"));
        p.Comp = CSharpCompilation.Create(p.Name, trees, refs, new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, allowUnsafe: true));
        foreach (var t in trees) treeProj[t] = p;
    }

    string GlobalUsings(Proj p)
    {
        var props = p.Xml.ToString();
        for (var d = new DirectoryInfo(p.Dir); d != null && d.FullName.StartsWith(root); d = d.Parent)
        {
            var f = Path.Combine(d.FullName, "Directory.Build.props");
            if (File.Exists(f)) props += File.ReadAllText(f);
        }
        var u = Regex.Matches(props, @"<Using\s+Include=""([^""]+)""\s*/?>").Select(m => m.Groups[1].Value).ToList();
        if (Regex.IsMatch(props, @"<ImplicitUsings>\s*(enable|true)", RegexOptions.IgnoreCase))
        {
            u.AddRange(new[] { "System", "System.Collections.Generic", "System.IO", "System.Linq", "System.Net.Http", "System.Threading", "System.Threading.Tasks" });
            if (props.Contains("Sdk.Web") || props.Contains("Sdk.Worker"))
                u.AddRange(new[] { "Microsoft.Extensions.Configuration", "Microsoft.Extensions.DependencyInjection", "Microsoft.Extensions.Hosting", "Microsoft.Extensions.Logging" });
            if (props.Contains("Sdk.Web"))
                u.AddRange(new[] { "System.Net.Http.Json", "Microsoft.AspNetCore.Builder", "Microsoft.AspNetCore.Hosting", "Microsoft.AspNetCore.Http", "Microsoft.AspNetCore.Routing" });
        }
        return string.Concat(u.Distinct().Select(n => $"global using global::{n};\n"));
    }

    IEnumerable<string> PackageDlls(Proj p)
    {
        foreach (var h in p.Xml.Descendants().Where(e => e.Name.LocalName == "HintPath"))
            yield return Path.GetFullPath(Path.Combine(p.Dir, h.Value.Replace('\\', Path.DirectorySeparatorChar)));
        var assets = Path.Combine(p.Dir, "obj", "project.assets.json");
        if (!File.Exists(assets))
        {
            if (p.Xml.Descendants().Any(e => e.Name.LocalName == "PackageReference"))
                unrestored.Add(p.Name);
            yield break;
        }
        JsonNode j = null;
        try { j = JsonNode.Parse(File.ReadAllText(assets)); } catch { }
        if (j == null) yield break;
        var folders = (j["packageFolders"] as JsonObject)?.Select(k => k.Key).ToList() ?? new();
        var target = (j["targets"] as JsonObject)?.FirstOrDefault().Value as JsonObject;
        if (target == null) yield break;
        foreach (var lib in target)
        {
            if (lib.Value?["compile"] is not JsonObject c || j["libraries"]?[lib.Key]?["path"]?.ToString() is not string path) continue;
            foreach (var dll in c.Where(k => k.Key.EndsWith(".dll")))
                foreach (var f in folders)
                {
                    var full = Path.Combine(f, path, dll.Key);
                    if (File.Exists(full)) { yield return full; break; }
                }
        }
    }

    // ---------- helpers ----------
    SemanticModel Model(SyntaxTree t) => models.TryGetValue(t, out var m) ? m : models[t] = treeProj[t].Comp.GetSemanticModel(t);
    static string Key(ISymbol s) => s.OriginalDefinition.ToDisplayString(SymbolDisplayFormat.CSharpErrorMessageFormat);
    static int Line(SyntaxNode n) => n.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
    static string Txt(SyntaxNode n, int max = 110)
    {
        var s = Regex.Replace(n.ToString(), @"\s+", " ");
        return s.Length > max ? s[..(max - 1)] + "…" : s;
    }
    static bool Derives(ITypeSymbol t, string name)
    {
        for (; t != null; t = t.BaseType) if (t.Name == name || (name == "DbContext" && t.Name.EndsWith("DbContext"))) return true;
        return false;
    }
    static string Attr(AttributeSyntax a) { var n = a.Name.ToString().Split('.').Last(); return n.EndsWith("Attribute") ? n[..^9] : n; }
    static string AttrArg(AttributeSyntax a, SemanticModel m)
    {
        var arg = a?.ArgumentList?.Arguments.FirstOrDefault(q => q.NameEquals == null);
        return arg == null ? null : m.GetConstantValue(arg.Expression).Value as string ?? arg.Expression.ToString().Trim('"');
    }
    static string InvName(InvocationExpressionSyntax i) => i.Expression switch
    {
        MemberAccessExpressionSyntax m => m.Name.Identifier.Text,
        MemberBindingExpressionSyntax b => b.Name.Identifier.Text,
        SimpleNameSyntax s => s.Identifier.Text,
        _ => ""
    };
    static ExpressionSyntax Receiver(InvocationExpressionSyntax i) => i.Expression switch
    {
        MemberAccessExpressionSyntax m => m.Expression,
        // in a?.B()?.C() the nearest ?. above .B() has .B() on its left; the receiver belongs to the one that has it on its right
        MemberBindingExpressionSyntax => i.Ancestors().OfType<ConditionalAccessExpressionSyntax>().FirstOrDefault(c => c.WhenNotNull.Span.Contains(i.Span))?.Expression,
        _ => null
    };
    static ExpressionSyntax Strip(ExpressionSyntax e)
    {
        while (true) switch (e)
        {
            case ParenthesizedExpressionSyntax p: e = p.Expression; break;
            case AwaitExpressionSyntax a: e = a.Expression; break;
            case CastExpressionSyntax c: e = c.Expression; break;
            case PostfixUnaryExpressionSyntax pu when pu.IsKind(SyntaxKind.SuppressNullableWarningExpression): e = pu.Operand; break;
            case InvocationExpressionSyntax i when InvName(i) == "ConfigureAwait": e = Receiver(i); break;
            default: return e;
        }
    }

    // ---------- run ----------
    public void Run()
    {
        foreach (var p in projs)
            foreach (var t in p.Comp.SyntaxTrees)
            {
                var m = Model(t); var r = t.GetRoot();
                foreach (var td in r.DescendantNodes().OfType<TypeDeclarationSyntax>())
                {
                    if (m.GetDeclaredSymbol(td) is not INamedTypeSymbol s || s.TypeKind is TypeKind.Interface) continue;
                    if (!s.IsAbstract)
                    {
                        var bases = s.AllInterfaces.Cast<INamedTypeSymbol>().ToList();
                        for (var b = s.BaseType; b != null && b.SpecialType != SpecialType.System_Object; b = b.BaseType) bases.Add(b);
                        foreach (var b in bases)
                        {
                            var k = Key(b);
                            if (!impls.TryGetValue(k, out var l)) impls[k] = l = new();
                            if (!l.Any(z => Key(z) == Key(s))) l.Add(s);
                        }
                    }
                    foreach (var bt in td.BaseList?.Types.Select(q => q.Type) ?? Enumerable.Empty<TypeSyntax>())
                    {
                        var g = bt.DescendantNodesAndSelf().OfType<GenericNameSyntax>().FirstOrDefault();
                        if (g == null || !Regex.IsMatch(g.Identifier.Text, @"^(I(Request|Notification|Command|Query|Message)Handler|IConsumer|AbstractRequestHandler)$")) continue;
                        var h = s.GetMembers().OfType<IMethodSymbol>().FirstOrDefault(q => q.Name is "Handle" or "HandleAsync" or "Consume");
                        var rt = m.GetTypeInfo(g.TypeArgumentList.Arguments[0]).Type;
                        if (h != null && rt != null) mediator[Key(rt)] = h;
                    }
                }
                foreach (var inv in r.DescendantNodes().OfType<InvocationExpressionSyntax>())
                {
                    if (!Regex.IsMatch(InvName(inv), @"^(Try)?Add(Keyed)?(Scoped|Transient|Singleton|HttpClient)$|^(Register(Type|Singleton|Instance)?|As|To|ImplementedBy)$")) continue;
                    var ga = (inv.Expression as MemberAccessExpressionSyntax)?.Name as GenericNameSyntax;
                    if (InvName(inv) is "As" or "To" or "ImplementedBy")
                    {
                        // Autofac: RegisterType<C>().As<I>()   Ninject: Bind<I>().To<C>()   Windsor: For<I>().ImplementedBy<C>()
                        GenericNameSyntax other = null;
                        for (var q = Receiver(inv); q is InvocationExpressionSyntax qi && other == null; q = Receiver(qi))
                            if (InvName(qi) is "RegisterType" or "Bind" or "For") other = qi.Expression.DescendantNodesAndSelf().OfType<GenericNameSyntax>().LastOrDefault();
                        if (other != null && ga?.TypeArgumentList.Arguments.Count == 1)
                        {
                            var a = m.GetTypeInfo(other.TypeArgumentList.Arguments[0]).Type; var c = m.GetTypeInfo(ga.TypeArgumentList.Arguments[0]).Type;
                            if (InvName(inv) == "As") Reg(c, a); else Reg(a, c);
                        }
                        continue;
                    }
                    if (ga?.TypeArgumentList.Arguments.Count == 2) Reg(m.GetTypeInfo(ga.TypeArgumentList.Arguments[0]).Type, m.GetTypeInfo(ga.TypeArgumentList.Arguments[1]).Type);
                    else if (ga?.TypeArgumentList.Arguments.Count == 1)
                    {
                        // AddScoped<IFoo>(sp => new Foo(...))
                        var n = inv.ArgumentList.DescendantNodes().OfType<ObjectCreationExpressionSyntax>().LastOrDefault();
                        if (n != null) Reg(m.GetTypeInfo(ga.TypeArgumentList.Arguments[0]).Type, m.GetTypeInfo(n).Type);
                    }
                    else
                    {
                        var ty = inv.ArgumentList.Arguments.Select(a => a.Expression).OfType<TypeOfExpressionSyntax>().Select(q => m.GetTypeInfo(q.Type).Type).ToList();
                        if (ty.Count == 2) Reg(ty[0], ty[1]);
                    }
                }
            }
        foreach (var p in projs) foreach (var t in p.Comp.SyntaxTrees) Guard(() => FindEntries(t), Path.GetFileName(t.FilePath));
        while (work.Count > 0) { var (run, what) = work.Dequeue(); Guard(run, what); }
    }
    static string BodyOf(string name, SyntaxNode at) => $"the body of {name} ({Path.GetFileName(at.SyntaxTree.FilePath)}:{Line(at)})";
    void Guard(Action a, string what) { try { a(); } catch (Exception e) { warnings.Add($"Skipped {what}: {e.GetType().Name} {e.Message}"); } }
    void Reg(ITypeSymbol i, ITypeSymbol c)
    {
        if (i == null || c == null) return;
        var a = Key(i.OriginalDefinition); var b = Key(c.OriginalDefinition);
        // open generics: typeof(IRepo<>) displays as IRepo<>, normalise by declared form
        if (i is INamedTypeSymbol ni && ni.IsUnboundGenericType) a = Key(ni.ConstructedFrom);
        if (c is INamedTypeSymbol nc && nc.IsUnboundGenericType) b = Key(nc.ConstructedFrom);
        di[a] = b;
    }

    void FindEntries(SyntaxTree t)
    {
        var m = Model(t); var r = t.GetRoot();
        foreach (var md in r.DescendantNodes().OfType<MethodDeclarationSyntax>())
        {
            var attrs = md.AttributeLists.SelectMany(a => a.Attributes).ToList();
            var sym = m.GetDeclaredSymbol(md); if (sym == null) continue;
            var cls = sym.ContainingType;
            var fn = attrs.FirstOrDefault(a => Attr(a) is "Function" or "FunctionName");
            if (fn != null) { AddEntry(NodeFor(sym), "Function " + (AttrArg(fn, m) ?? sym.Name)); continue; }
            if (treeProj[t].Legacy && cls != null && (Derives(cls, "ApiController") || Derives(cls, "Controller") || Derives(cls, "AsyncController"))) { LegacyAction(md, sym, attrs, m, treeProj[t]); continue; }
            var http = attrs.Where(a => Regex.IsMatch(Attr(a), "^Http(Get|Post|Put|Patch|Delete|Head)$")).ToList();
            if (http.Count > 0 && cls != null)
            {
                string prefix = "";
                AttributeSyntax ra = null; SemanticModel rm = m;
                for (var c = cls; c != null && ra == null; c = c.BaseType)
                    foreach (var d in c.DeclaringSyntaxReferences.Select(z => z.GetSyntax()).OfType<TypeDeclarationSyntax>())
                    {
                        ra ??= d.AttributeLists.SelectMany(a => a.Attributes).FirstOrDefault(a => Attr(a) == "Route");
                        if (ra != null && rm == m) rm = Model(ra.SyntaxTree);
                    }
                if (ra != null) prefix = AttrArg(ra, rm) ?? "";
                var own = AttrArg(attrs.FirstOrDefault(a => Attr(a) == "Route"), m);
                foreach (var h in http)
                {
                    var tail = AttrArg(h, m) ?? own ?? "";
                    var route = tail.StartsWith("/") || tail.StartsWith("~/") ? tail.TrimStart('~') : prefix + "/" + tail;
                    var area = Regex.Replace(cls.Name, "Controller$", "");
                    route = route.Replace("[controller]", area, StringComparison.OrdinalIgnoreCase).Replace("[action]", sym.Name, StringComparison.OrdinalIgnoreCase);
                    AddEndpoint(NodeFor(sym), Attr(h)[4..].ToUpper(), route);
                }
            }
            else if (md.Modifiers.Any(SyntaxKind.OverrideKeyword) && sym.Name == "ExecuteAsync" && Derives(cls, "BackgroundService"))
                AddEntry(NodeFor(sym), "Background " + cls.Name);
        }
        foreach (var inv in r.DescendantNodes().OfType<InvocationExpressionSyntax>())
        {
            var mm = Regex.Match(InvName(inv), "^Map(Get|Post|Put|Patch|Delete)$");
            if (!mm.Success || inv.ArgumentList.Arguments.Count < 2) continue;
            var verb = mm.Groups[1].Value.ToUpper();
            var tail = inv.ArgumentList.Arguments[0].Expression;
            var routes = GroupPrefixes(Receiver(inv), m).Select(g => g + "/" + (Str(tail, m) ?? "{" + Txt(tail, 40) + "}")).ToList();
            var h = inv.ArgumentList.Arguments[1].Expression;
            string id = null;
            if (h is AnonymousFunctionExpressionSyntax lam) id = LambdaNode(lam, m, verb + " " + Norm(routes[0]));
            else if ((m.GetSymbolInfo(h).Symbol ?? m.GetSymbolInfo(h).CandidateSymbols.FirstOrDefault()) is IMethodSymbol ms && ms.DeclaringSyntaxReferences.Length > 0) id = NodeFor(ms);
            if (id != null) foreach (var route in routes) AddEndpoint(id, verb, route);
        }
    }
    // ---- ASP.NET Web API 2 and MVC 5 ----
    readonly Dictionary<Proj, List<(string Route, bool Api, string Dir)>> conv = new();
    List<(string Route, bool Api, string Dir)> Conventions(Proj p)
    {
        if (conv.TryGetValue(p, out var l)) return l;
        conv[p] = l = new();
        foreach (var t in p.Comp.SyntaxTrees)
            foreach (var i in t.GetRoot().DescendantNodes().OfType<InvocationExpressionSyntax>().Where(i => InvName(i) is "MapHttpRoute" or "MapRoute"))
            {
                var a = i.ArgumentList.Arguments;
                var arg = a.FirstOrDefault(q => q.NameColon?.Name.ToString() is "routeTemplate" or "url") ?? a.Where(q => q.NameColon == null).ElementAtOrDefault(1);
                var area = i.Ancestors().OfType<ClassDeclarationSyntax>().Any(c => c.BaseList?.ToString().Contains("AreaRegistration") == true);
                if (Str(arg?.Expression, Model(t)) is string s) l.Add((s, InvName(i) == "MapHttpRoute", area ? Path.GetDirectoryName(t.FilePath) + Path.DirectorySeparatorChar : null));
            }
        if (!l.Any(q => q.Api)) l.Add(("api/{controller}/{id}", true, null));
        if (!l.Any(q => !q.Api && q.Dir == null)) l.Add(("{controller}/{action}/{id}", false, null));
        return l;
    }
    void LegacyAction(MethodDeclarationSyntax md, IMethodSymbol sym, List<AttributeSyntax> attrs, SemanticModel m, Proj p)
    {
        if (sym.DeclaredAccessibility != Accessibility.Public || sym.IsStatic || sym.IsOverride || sym.ContainingType.IsAbstract || attrs.Any(a => Attr(a) is "NonAction" or "ChildActionOnly")) return;
        var cls = sym.ContainingType; var api = Derives(cls, "ApiController");
        var ctl = Regex.Replace(cls.Name, "Controller$", "");
        var action = AttrArg(attrs.FirstOrDefault(a => Attr(a) == "ActionName"), m) ?? sym.Name;
        var verbs = attrs.Select(a => Regex.Match(Attr(a), "^Http(Get|Post|Put|Patch|Delete|Head|Options)$")).Where(q => q.Success).Select(q => q.Groups[1].Value.ToUpper()).ToList();
        foreach (var av in attrs.Where(a => Attr(a) == "AcceptVerbs")) verbs.AddRange(Regex.Matches(av.ArgumentList?.ToString() ?? "", "(?i)get|post|put|patch|delete").Select(q => q.Value.ToUpper()));
        if (verbs.Count == 0) { var k = Regex.Match(sym.Name, "^(Get|Post|Put|Patch|Delete|Head|Options)"); verbs.Add(api ? (k.Success ? k.Value.ToUpper() : "POST") : "GET"); }
        AttributeSyntax On(string n)
        {
            for (var c = cls; c != null; c = c.BaseType)
                foreach (var d in c.DeclaringSyntaxReferences.Select(z => z.GetSyntax()).OfType<TypeDeclarationSyntax>())
                    if (d.AttributeLists.SelectMany(a => a.Attributes).FirstOrDefault(a => Attr(a) == n) is AttributeSyntax f) return f;
            return null;
        }
        string Val(string n) { var a = On(n); return a == null ? null : AttrArg(a, Model(a.SyntaxTree)) ?? ""; }
        var prefix = (Val("RoutePrefix") ?? "") + "/";
        if (!api && Val("RouteArea") is string ra) prefix = ra + "/" + prefix;
        string Fill(string r)
        {
            r = Regex.Replace(r, @"\{controller\}", ctl, RegexOptions.IgnoreCase); r = Regex.Replace(r, @"\{action\}", action, RegexOptions.IgnoreCase);
            return r;
        }
        var routes = new List<string>();
        var own = attrs.Where(a => Attr(a) == "Route").Select(a => AttrArg(a, m) ?? "").ToList();
        if (own.Count == 0 && Val("Route") is string cr) own.Add(cr);
        foreach (var o in own) routes.Add(Fill(o.StartsWith("~/") ? o[1..] : prefix + o));
        if (own.Count == 0)
            foreach (var c in Conventions(p).Where(c => c.Api == api && (c.Dir == null ? !Conventions(p).Any(z => z.Dir != null && md.SyntaxTree.FilePath.StartsWith(z.Dir)) : md.SyntaxTree.FilePath.StartsWith(c.Dir))))
            {
                // {id} is optional in convention routes: keep it only when the action takes it
                var r = string.Join("/", c.Route.Split('/').Where(q => q is var w && (!Regex.IsMatch(w, @"^\{(?!controller|action)\w+\}$", RegexOptions.IgnoreCase) || sym.Parameters.Any(z => string.Equals(z.Name, w.Trim('{', '}'), StringComparison.OrdinalIgnoreCase)))));
                if (Regex.IsMatch(r, @"\{controller\}", RegexOptions.IgnoreCase) || c.Route.Contains(ctl, StringComparison.OrdinalIgnoreCase)) routes.Add(Fill(r));
            }
        foreach (var v in verbs.Distinct()) foreach (var r in routes.Distinct()) AddEndpoint(NodeFor(sym), v, r);
    }
    // Every prefix a route builder can carry. A builder that is a parameter gets the prefixes its callers pass in.
    List<string> GroupPrefixes(ExpressionSyntax e, SemanticModel m, int depth = 0)
    {
        e = e == null ? null : Strip(e);
        if (depth > 30 || e == null) return new() { "" };
        if (e is InvocationExpressionSyntax i)
        {
            var outer = GroupPrefixes(Receiver(i), m, depth + 1);
            if (InvName(i) != "MapGroup" || i.ArgumentList.Arguments.Count == 0) return outer;
            var arg = i.ArgumentList.Arguments[0].Expression; var own = Str(arg, m) ?? "{" + Txt(arg, 40) + "}";
            return outer.Select(p => p + "/" + own).ToList();
        }
        var sym = m.GetSymbolInfo(e).Symbol;
        if (sym is ILocalSymbol l && l.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax() is VariableDeclaratorSyntax { Initializer.Value: var v }) return GroupPrefixes(v, m, depth + 1);
        if (sym is IParameterSymbol { ContainingSymbol: IMethodSymbol owner } ps)
        {
            var found = CallerPrefixes(owner, ps, depth + 1).Distinct().ToList();
            if (found.Count > 0) return found;
        }
        return new() { "" };
    }
    Dictionary<string, List<InvocationExpressionSyntax>> calls;          // method name -> calls to it
    readonly HashSet<string> tracing = new();                            // methods being traced, to stop at recursion
    (ISymbol Var, INamedTypeSymbol Type) self;                           // variable known to hold this concrete type
    List<string> CallerPrefixes(IMethodSymbol owner, IParameterSymbol ps, int depth)
    {
        var r = new List<string>();
        if (!tracing.Add(Key(owner))) return r;
        var saved = self;
        try
        {
            calls ??= projs.SelectMany(p => p.Comp.SyntaxTrees).SelectMany(t => t.GetRoot().DescendantNodes().OfType<InvocationExpressionSyntax>()).GroupBy(InvName).ToDictionary(g => g.Key, g => g.ToList());
            if (!calls.TryGetValue(owner.Name, out var sites)) return r;
            // the call may go through the interface or base method that this one implements
            var cls = owner.ContainingType; var keys = new HashSet<string> { Key(owner) };
            for (var o = owner.OverriddenMethod; o != null; o = o.OverriddenMethod) keys.Add(Key(o));
            foreach (var im in cls.AllInterfaces.SelectMany(q => q.GetMembers().OfType<IMethodSymbol>()))
                if (SymbolEqualityComparer.Default.Equals(cls.FindImplementationForInterfaceMember(im), owner)) keys.Add(Key(im));
            foreach (var c in sites)
            {
                var cm = Model(c.SyntaxTree);
                if (cm.GetSymbolInfo(c).Symbol is not IMethodSymbol called || !keys.Contains(Key(called.ReducedFrom ?? called))) continue;
                var at = ps.Ordinal - (called.ReducedFrom != null ? 1 : 0);
                var arg = at < 0 ? Receiver(c) : c.ArgumentList.Arguments.FirstOrDefault(a => a.NameColon?.Name.Identifier.Text == ps.Name)?.Expression
                    ?? (c.ArgumentList.Arguments.ElementAtOrDefault(at) is { NameColon: null } pos ? pos.Expression : null);
                if (arg == null) continue;
                self = Receiver(c) is ExpressionSyntax rc && !owner.IsStatic ? (cm.GetSymbolInfo(rc).Symbol, cls) : default;
                r.AddRange(GroupPrefixes(arg, cm, depth));
            }
            return r;
        }
        finally { self = saved; tracing.Remove(Key(owner)); }
    }
    // module.Name, where module is typed as an interface or base class: read it from the concrete class being traced
    ISymbol OnSelf(ExpressionSyntax e, ISymbol s, SemanticModel m)
    {
        if (self.Var == null || s is not IPropertySymbol p || e is not MemberAccessExpressionSyntax ma || !SymbolEqualityComparer.Default.Equals(m.GetSymbolInfo(ma.Expression).Symbol, self.Var)) return s;
        // compared by name: each project has its own copy of a shared interface's symbols
        if (p.ContainingType.TypeKind == TypeKind.Interface)
            return self.Type.AllInterfaces.SelectMany(q => q.GetMembers(p.Name)).Where(q => Key(q) == Key(p)).Select(q => self.Type.FindImplementationForInterfaceMember(q)).FirstOrDefault(q => q != null) ?? s;
        for (var t = self.Type; t != null; t = t.BaseType) if (t.GetMembers(p.Name).OfType<IPropertySymbol>().FirstOrDefault() is IPropertySymbol q) return q;
        return s;
    }
    static string Norm(string r) => "/" + string.Join("/", Regex.Replace(r, @"\{\*{0,2}(\w+)[^}]*\}", "{$1}").Split('/', StringSplitOptions.RemoveEmptyEntries));
    void AddEndpoint(string id, string verb, string route)
    {
        route = Norm(route);
        endpoints.Add(new JsonObject { ["id"] = id, ["m"] = verb, ["r"] = route });
        nodes[id]["ep"] = verb + " " + route;
    }
    void AddEntry(string id, string title) => entries.Add(new JsonObject { ["id"] = id, ["title"] = title });

    // ---------- nodes ----------
    JsonObject NewNode(string key, string name, string type, SyntaxNode at, out string id)
    {
        id = "n" + (ids.Count + 1); ids[key] = id;
        var n = new JsonObject { ["n"] = name, ["k"] = "fn", ["p"] = treeProj[at.SyntaxTree].Name };
        if (type != null) n["ty"] = type;
        n["f"] = Path.GetRelativePath(root, at.SyntaxTree.FilePath).Replace('\\', '/'); n["l"] = Line(at);
        nodes[id] = n; return n;
    }
    string DataNode(string kind, string name)
    {
        var key = kind + ":" + name;
        if (ids.TryGetValue(key, out var id)) return id;
        id = "n" + (ids.Count + 1); ids[key] = id;
        nodes[id] = new JsonObject { ["n"] = name, ["k"] = kind, ["p"] = kind == "redis" ? "Redis" : "SQL" };
        return id;
    }
    string NodeFor(IMethodSymbol s)
    {
        s = (s.ReducedFrom ?? s).OriginalDefinition;
        s = s.PartialImplementationPart ?? s;
        var syn = s.DeclaringSyntaxReferences.First().GetSyntax();
        var key = "m:" + Key(s) + "@" + syn.SyntaxTree.FilePath + ":" + syn.SpanStart;
        if (ids.TryGetValue(key, out var got)) return got;
        var node = NewNode(key, s.Name, s.MethodKind == MethodKind.LocalFunction ? null : s.ContainingType?.Name, syn, out var id);
        Params(node, s.Parameters);
        var rt = Unwrap(s.ReturnType);
        if (rt != null) node["r"] = Sample(rt);
        var m = Model(syn.SyntaxTree);
        work.Enqueue((() =>
        {
            SyntaxNode body = syn switch
            {
                BaseMethodDeclarationSyntax b => (SyntaxNode)b.Body ?? b.ExpressionBody,
                LocalFunctionStatementSyntax l => (SyntaxNode)l.Body ?? l.ExpressionBody,
                _ => null
            };
            if (body != null) node["b"] = Body(body, m);
        }, BodyOf(s.ContainingType?.Name + "." + s.Name, syn)));
        return id;
    }
    string LambdaNode(AnonymousFunctionExpressionSyntax l, SemanticModel m, string name)
    {
        var node = NewNode("l:" + l.SyntaxTree.FilePath + l.SpanStart, name, null, l, out var id);
        if (m.GetSymbolInfo(l).Symbol is IMethodSymbol s) Params(node, s.Parameters);
        work.Enqueue((() => node["b"] = Body(l.Body, m), BodyOf(name, l)));
        return id;
    }
    void Params(JsonObject node, IEnumerable<IParameterSymbol> ps)
    {
        var a = new JsonArray();
        foreach (var p in ps)
        {
            if (p.Type.Name is "CancellationToken" or "HttpContext" or "HttpRequest" or "ILogger") continue;
            if (p.Type.TypeKind == TypeKind.Interface && !IsCollection(p.Type, out _)) continue; // injected service
            if (p.Type.TypeKind == TypeKind.Delegate) continue;
            a.Add(new JsonArray(p.Name, Sample(p.Type, p.Name)));
        }
        if (a.Count > 0) node["a"] = a;
    }
    JsonArray Body(SyntaxNode b, SemanticModel m)
    {
        var o = new List<JsonObject>(); var w = new Walker(this, m);
        if (b is ArrowExpressionClauseSyntax a) w.Ret(a.Expression, o, a);
        else if (b is ExpressionSyntax e) w.Ret(e, o, e);
        else w.V(b, o);
        return Arr(o);
    }
    static JsonArray Arr(List<JsonObject> l) { var a = new JsonArray(); foreach (var i in l) a.Add(i); return a; }

    // ---------- sample payloads from types ----------
    static ITypeSymbol Unwrap(ITypeSymbol t)
    {
        while (t is INamedTypeSymbol n && n.IsGenericType && n.Name is "Task" or "ValueTask" or "ActionResult" or "Nullable" or "Ok" or "Results")
        {
            if (((INamedTypeSymbol)t).TypeArguments.Length == 0) return null;
            t = ((INamedTypeSymbol)t).TypeArguments[0];
        }
        return t == null || t.SpecialType == SpecialType.System_Void || t.Name is "Task" or "ValueTask" or "IActionResult" or "ActionResult" or "IResult" or "IHttpActionResult" or "HttpResponseMessage" or "JsonResult" or "ViewResult" or "PartialViewResult" or "RedirectToRouteResult" || t.TypeKind == TypeKind.Error && t.Name == "" ? null : t;
    }
    static bool IsCollection(ITypeSymbol t, out ITypeSymbol el)
    {
        el = null;
        if (t is IArrayTypeSymbol a) { el = a.ElementType; return true; }
        if (t is INamedTypeSymbol n && n.TypeArguments.Length == 1 && Regex.IsMatch(n.Name, "^(I?(List|Collection|Enumerable|ReadOnlyList|ReadOnlyCollection|Set|AsyncEnumerable|Queryable)|HashSet|ImmutableArray|ImmutableList)$")) { el = n.TypeArguments[0]; return true; }
        return false;
    }
    string Sample(ITypeSymbol t, string hint = null)
    {
        t = Unwrap(t); if (t == null || t.TypeKind == TypeKind.TypeParameter) return null;
        var prim = IsPrim(t);
        var k = t.ToDisplayString(SymbolDisplayFormat.MinimallyQualifiedFormat).TrimEnd('?');
        if (t.IsAnonymousType) k = "anonymous " + string.Join(",", t.GetMembers().OfType<IPropertySymbol>().Select(p => p.Name));
        if (prim && hint != null) k = $"{hint}: {k}";
        if (!samples.ContainsKey(k)) samples[k] = Make(t, hint, 0);
        return k;
    }
    static bool IsPrim(ITypeSymbol t) => t.SpecialType != SpecialType.None && t.SpecialType != SpecialType.System_Object || t.TypeKind == TypeKind.Enum || t.Name is "Guid" or "DateTimeOffset" or "DateOnly" or "TimeSpan";
    JsonNode Make(ITypeSymbol t, string name, int depth)
    {
        t = Unwrap(t); if (t == null) return null;
        var n = (name ?? "").ToLowerInvariant();
        switch (t.SpecialType)
        {
            case SpecialType.System_String:
                if (n.Contains("email")) return "sam@example.com";
                if (n.Contains("phone")) return "555-0100";
                if (n.Contains("status")) return "Open";
                if (n.Contains("sku")) return "SKU-2201";
                if (n.Contains("url")) return "https://example.com";
                if (n.Contains("currency")) return "USD";
                if (n.EndsWith("id")) return "ID-1042";
                if (n.Contains("name")) return "Sample name";
                return string.IsNullOrEmpty(name) ? "text" : "sample " + n;
            case SpecialType.System_Boolean: return true;
            case SpecialType.System_Decimal: case SpecialType.System_Double: case SpecialType.System_Single: return 129.95;
            case SpecialType.System_DateTime: return "2026-01-15T10:30:00Z";
            case SpecialType.System_Char: return "A";
            case SpecialType.System_Object: return new JsonObject();
        }
        if (t.SpecialType is >= SpecialType.System_SByte and <= SpecialType.System_UInt64)
            return n.Contains("quantity") || n is "qty" or "count" ? 2 : n.EndsWith("id") ? 1042 : n.Contains("page") ? 1 : 10;
        if (t.TypeKind == TypeKind.Enum) return t.GetMembers().OfType<IFieldSymbol>().FirstOrDefault()?.Name;
        switch (t.Name)
        {
            case "Guid": return "7f3c1e52-0000-4000-8000-000000001042";
            case "DateTimeOffset": return "2026-01-15T10:30:00Z";
            case "DateOnly": return "2026-01-15";
            case "TimeSpan": return "00:05:00";
        }
        if (IsCollection(t, out var el)) return depth > 3 ? new JsonArray() : new JsonArray(Make(el, null, depth + 1));
        if (t.TypeKind == TypeKind.TypeParameter) return $"<{t.Name}>";
        if (t.TypeKind == TypeKind.Error || t.Locations.All(l => !l.IsInSource) && !t.IsAnonymousType) return $"<{t.Name}>";
        if (depth > 3) return $"<{t.Name}>";
        var o = new JsonObject();
        for (var b = t; b != null && b.SpecialType != SpecialType.System_Object; b = b.BaseType)
            foreach (var p in b.GetMembers().OfType<IPropertySymbol>())
                if (p.DeclaredAccessibility == Accessibility.Public && !p.IsStatic && !p.IsIndexer && p.Name != "EqualityContract")
                {
                    var nm = char.ToLowerInvariant(p.Name[0]) + p.Name[1..];
                    if (!o.ContainsKey(nm)) o[nm] = Make(p.Type, p.Name, depth + 1);
                }
        return o;
    }

    // ---------- constant-ish strings (SQL, keys, URLs) ----------
    string Str(ExpressionSyntax e, SemanticModel m, int depth = 0)
    {
        if (e == null || depth > 6) return null;
        e = Strip(e);
        if (!ReferenceEquals(m.SyntaxTree, e.SyntaxTree)) m = Model(e.SyntaxTree);
        var c = m.GetConstantValue(e);
        if (c.HasValue && c.Value is string s) return s;
        switch (e)
        {
            case InterpolatedStringExpressionSyntax i:
                return string.Concat(i.Contents.Select(z => z is InterpolatedStringTextSyntax tx ? tx.TextToken.ValueText : z is InterpolationSyntax ip ? Str(ip.Expression, m, depth + 1) ?? "{" + Txt(ip.Expression, 40) + "}" : ""));
            case BinaryExpressionSyntax b when b.IsKind(SyntaxKind.AddExpression):
                var l = Str(b.Left, m, depth + 1); var r = Str(b.Right, m, depth + 1);
                return l == null && r == null ? null : (l ?? "{" + Txt(b.Left, 30) + "}") + (r ?? "{" + Txt(b.Right, 30) + "}");
            case InvocationExpressionSyntax inv: // key helper such as CacheKeys.Order(id)
                if (m.GetSymbolInfo(inv).Symbol is IMethodSymbol ms && (ms.OriginalDefinition.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax()) is MethodDeclarationSyntax md)
                    return Str(md.ExpressionBody?.Expression ?? (md.Body?.Statements.LastOrDefault() as ReturnStatementSyntax)?.Expression, m, depth + 1);
                return null;
            case IdentifierNameSyntax or MemberAccessExpressionSyntax:
                var d = OnSelf(e, m.GetSymbolInfo(e).Symbol, m)?.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax();
                if (d is VariableDeclaratorSyntax { Initializer.Value: var v }) return Str(v, m, depth + 1);
                if (d is PropertyDeclarationSyntax pd) return Str(pd.ExpressionBody?.Expression ?? pd.Initializer?.Value, m, depth + 1);
                return null;
        }
        return null;
    }

    IMethodSymbol Resolve(IMethodSymbol s, out int options)
    {
        options = 0;
        s = (s.ReducedFrom ?? s).OriginalDefinition;
        var ct = s.ContainingType;
        if (ct == null || !(ct.TypeKind == TypeKind.Interface || s.IsAbstract || s.IsVirtual || s.IsOverride)) return s;
        if (!impls.TryGetValue(Key(ct), out var cands)) return s;
        options = cands.Count;
        INamedTypeSymbol pick = null;
        if (pinned.TryGetValue(ct.Name, out var pin)) pick = cands.FirstOrDefault(c => c.Name == pin);
        if (pick == null && di.TryGetValue(Key(ct), out var reg)) pick = cands.FirstOrDefault(c => Key(c) == reg);
        if (pick == null && !(ct.TypeKind == TypeKind.Interface || s.IsAbstract)) return s;
        var guessed = pick == null && cands.Count > 1;
        pick ??= cands[0];
        if (guessed) warnings.Add($"{ct.Name} has {cands.Count} implementations and no registration was found; used {pick.Name}. Pin it in overrides.json if wrong.");
        for (var c = pick; c != null; c = c.BaseType)
        {
            var i = c.AllInterfaces.FirstOrDefault(q => Key(q) == Key(ct));
            if (i != null)
            {
                var im = i.GetMembers(s.Name).OfType<IMethodSymbol>().FirstOrDefault(q => Key(q) == Key(s));
                if (im != null && pick.FindImplementationForInterfaceMember(im) is IMethodSymbol f && f.DeclaringSyntaxReferences.Length > 0) return f.OriginalDefinition;
            }
            var ov = c.GetMembers(s.Name).OfType<IMethodSymbol>().FirstOrDefault(q => q.Parameters.Length == s.Parameters.Length && !q.IsAbstract);
            if (ov != null) return ov.OriginalDefinition;
        }
        return s;
    }

    public JsonObject Output()
    {
        if (unrestored.Count > 0) warnings.Add($"Packages not restored for {string.Join(", ", unrestored)}; library calls were matched by name. Run 'dotnet restore' first for better accuracy.");
        var w = new JsonArray(); foreach (var s in warnings) w.Add(s);
        var pj = new JsonArray(); foreach (var p in projs) pj.Add(p.Name);
        return new JsonObject { ["projects"] = pj, ["nodes"] = nodes, ["endpoints"] = endpoints, ["entries"] = entries, ["samples"] = samples, ["warnings"] = w };
    }

    // ---------- method body -> small instruction list ----------
    class Walker
    {
        readonly Extractor x; readonly SemanticModel m;
        public Walker(Extractor x, SemanticModel m) { this.x = x; this.m = m; }

        List<JsonObject> Sub(SyntaxNode n) { var o = new List<JsonObject>(); if (n != null) V(n, o); return o; }

        void If(string cond, int line, List<JsonObject> t, List<JsonObject> e, List<JsonObject> o, string on = null, bool? nt = null)
        {
            if (t.Count == 0 && e.Count == 0) return;
            var i = new JsonObject { ["if"] = cond, ["l"] = line, ["t"] = Arr(t) };
            if (e.Count > 0) i["e"] = Arr(e);
            if (on != null) { i["on"] = on; i["nt"] = nt; }
            o.Add(i);
        }
        static (string, bool?) NullTest(string c)
        {
            Match k;
            if ((k = Regex.Match(c, @"^\(?(\w+)(\.\w+)?\s+is\s+not\s+null|^(\w+)\s*!=\s*null|^(\w+)\s+is\s+\{|^(\w+)\.HasValue")).Success) return (k.Groups.Cast<Group>().Where((g, i) => i is 1 or 3 or 4 or 5).First(g => g.Success).Value, false);
            if ((k = Regex.Match(c, @"^(\w+)\s+is\s+null|^(\w+)\s*==\s*null|^!(\w+)\.HasValue|^(\w+)\.IsNull")).Success) return (k.Groups.Cast<Group>().Skip(1).First(g => g.Success).Value, true);
            if ((k = Regex.Match(c, @"^(!?)string\.IsNullOr\w+\((\w+)\)", RegexOptions.IgnoreCase)).Success) return (k.Groups[2].Value, k.Groups[1].Value == "");
            if ((k = Regex.Match(c, @"^!(\w+)\.IsNull")).Success) return (k.Groups[1].Value, false);
            return (null, null);
        }

        static void Name(List<JsonObject> o, int from, string v)
        {
            for (int i = o.Count - 1; i >= from; i--)
            {
                if (o[i].ContainsKey("c") || o[i].ContainsKey("h")) { o[i]["v"] = v; return; }
            }
        }

        public void Ret(ExpressionSyntax e, List<JsonObject> o, SyntaxNode at)
        {
            var from = o.Count;
            if (e != null && Strip(e) is ConditionalExpressionSyntax ce)
            {
                V(ce.Condition, o); var ct = Txt(ce.Condition); var (con, cnt) = NullTest(ct);
                var a = new List<JsonObject>(); var b = new List<JsonObject>(); Ret(ce.WhenTrue, a, ce.WhenTrue); Ret(ce.WhenFalse, b, ce.WhenFalse);
                If(ct, Line(ce), a, b, o, con, cnt); return;
            }
            if (e != null) V(e, o);
            for (int i = from; i < o.Count; i++) if (i == o.Count - 1 && o[i].ContainsKey("c") && Strip(e) is InvocationExpressionSyntax) o[i]["rv"] = true;
            if (e is ThrowExpressionSyntax) return;
            var r = new JsonObject { ["ret"] = e == null ? "" : Txt(e), ["l"] = Line(at) };
            if (e != null)
            {
                var val = Strip(e);
                if (val is InvocationExpressionSyntax inv && Status(InvName(inv), inv) is int st && (Receiver(inv) == null || Receiver(inv).ToString() is "Results" or "TypedResults" or "this" or "base" or "Request"))
                {
                    r["st"] = st;
                    val = InvName(inv).StartsWith("Created") || InvName(inv) == "Problem" ? inv.ArgumentList.Arguments.LastOrDefault()?.Expression : inv.ArgumentList.Arguments.FirstOrDefault()?.Expression;
                    if (InvName(inv) is "CreateResponse" or "CreateErrorResponse" or "Content") val = inv.ArgumentList.Arguments.Skip(1).FirstOrDefault()?.Expression;
                    if (InvName(inv) is "View" or "PartialView") val = inv.ArgumentList.Arguments.Select(a => a.Expression).LastOrDefault(a => m.GetTypeInfo(a).Type?.SpecialType != SpecialType.System_String);
                    if (InvName(inv) is "RedirectToAction" or "InternalServerError") val = null;
                    if (InvName(inv) == "StatusCode") val = inv.ArgumentList.Arguments.Count > 1 ? inv.ArgumentList.Arguments[1].Expression : null;
                }
                if (val is LiteralExpressionSyntax lit && lit.IsKind(SyntaxKind.NullLiteralExpression)) r["nul"] = true;
                else if (val != null && x.Sample(m.GetTypeInfo(val).Type ?? m.GetTypeInfo(e).ConvertedType, val is IdentifierNameSyntax idn ? idn.Identifier.Text : (val as MemberAccessExpressionSyntax)?.Name.Identifier.Text) is string t) r["t"] = t;
            }
            o.Add(r);
        }
        static int? Status(string n, InvocationExpressionSyntax inv) => n switch
        {
            "Ok" or "Json" or "View" or "PartialView" => 200, "RedirectToAction" => 302, "HttpNotFound" => 404, "InternalServerError" => 500,
            "CreateResponse" or "CreateErrorResponse" or "Content" or "StatusCode" when Regex.Match(inv.ArgumentList.ToString(), @"HttpStatusCode\.(\w+)") is { Success: true } hs && Enum.TryParse<System.Net.HttpStatusCode>(hs.Groups[1].Value, out var hc) => (int)hc, "Created" or "CreatedAtAction" or "CreatedAtRoute" => 201, "Accepted" => 202, "NoContent" => 204,
            "BadRequest" or "ValidationProblem" => 400, "Unauthorized" => 401, "Forbid" => 403, "NotFound" => 404, "Conflict" => 409, "UnprocessableEntity" => 422, "Problem" => 500,
            "StatusCode" => int.TryParse(Regex.Match(inv.ArgumentList.ToString(), @"\d{3}").Value, out var v) ? v : null,
            _ => null
        };

        public void V(SyntaxNode n, List<JsonObject> o)
        {
            switch (n)
            {
                case null: case LocalFunctionStatementSyntax: case AnonymousFunctionExpressionSyntax: case TypeSyntax: return;
                case IfStatementSyntax i:
                    {
                        V(i.Condition, o); var c = Txt(i.Condition); var (on, nt) = NullTest(c);
                        If(c, Line(i), Sub(i.Statement), Sub(i.Else?.Statement), o, on, nt); return;
                    }
                case ConditionalExpressionSyntax c:
                    {
                        V(c.Condition, o); var t = Txt(c.Condition); var (on, nt) = NullTest(t);
                        If(t, Line(c), Sub(c.WhenTrue), Sub(c.WhenFalse), o, on, nt); return;
                    }
                case BinaryExpressionSyntax b when b.IsKind(SyntaxKind.CoalesceExpression):
                    {
                        var f = o.Count; V(b.Left, o); var id = "??" + b.SpanStart; Name(o, f, id);
                        If(Txt(Strip(b.Left), 60) + " is null", Line(b), Sub(b.Right), new(), o, id, true); return;
                    }
                case SwitchStatementSyntax s:
                    {
                        V(s.Expression, o); var cs = new JsonArray();
                        foreach (var sec in s.Sections) { var l = new List<JsonObject>(); foreach (var st in sec.Statements) V(st, l); cs.Add(new JsonObject { ["n"] = Txt(sec.Labels[0], 50), ["b"] = Arr(l) }); }
                        if (cs.Any(c => ((JsonArray)c["b"]).Count > 0)) o.Add(new JsonObject { ["sw"] = Txt(s.Expression), ["l"] = Line(s), ["cs"] = cs }); return;
                    }
                case SwitchExpressionSyntax s:
                    {
                        V(s.GoverningExpression, o); var cs = new JsonArray();
                        foreach (var a in s.Arms) cs.Add(new JsonObject { ["n"] = Txt(a.Pattern, 50), ["b"] = Arr(Sub(a.Expression)) });
                        if (cs.Any(c => ((JsonArray)c["b"]).Count > 0)) o.Add(new JsonObject { ["sw"] = Txt(s.GoverningExpression), ["l"] = Line(s), ["cs"] = cs }); return;
                    }
                case CommonForEachStatementSyntax f: V(f.Expression, o); Loop("foreach " + Txt(f.Expression, 60), f, f.Statement, o); return;
                case ForStatementSyntax f: Loop("for " + Txt((SyntaxNode)f.Condition ?? f, 60), f, f.Statement, o); return;
                case WhileStatementSyntax w: V(w.Condition, o); Loop("while " + Txt(w.Condition, 60), w, w.Statement, o); return;
                case DoStatementSyntax d: Loop("do while " + Txt(d.Condition, 60), d, d.Statement, o); return;
                case TryStatementSyntax t:
                    {
                        var b = Sub(t.Block); var ca = new JsonArray();
                        foreach (var c in t.Catches) ca.Add(new JsonObject { ["n"] = c.Declaration?.Type.ToString() ?? "Exception", ["l"] = Line(c), ["b"] = Arr(Sub(c.Block)) });
                        if (b.Count > 0) { var j = new JsonObject { ["try"] = Arr(b), ["l"] = Line(t) }; if (ca.Count > 0) j["ca"] = ca; o.Add(j); }
                        if (t.Finally != null) V(t.Finally.Block, o); return;
                    }
                case ReturnStatementSyntax r: Ret(r.Expression, o, r); return;
                case ThrowStatementSyntax t: V(t.Expression, o); Throw(t.Expression, t, o); return;
                case ThrowExpressionSyntax t: V(t.Expression, o); Throw(t.Expression, t, o); return;
                case VariableDeclaratorSyntax v when v.Initializer != null:
                    { var f = o.Count; V(v.Initializer.Value, o); if (Strip(v.Initializer.Value) is InvocationExpressionSyntax) Name(o, f, v.Identifier.Text); return; }
                case AssignmentExpressionSyntax a:
                    { var f = o.Count; V(a.Right, o); if (Strip(a.Right) is InvocationExpressionSyntax) Name(o, f, Txt(a.Left, 40)); return; }
                case InvocationExpressionSyntax inv: Invoke(inv, o); return;
                case MemberAccessExpressionSyntax ma when TypeName(ma) == "DbSet": Sql(o, ma, "SELECT", ma.Name.Identifier.Text, null, null); return;
            }
            foreach (var c in n.ChildNodes()) V(c, o);
        }
        void Loop(string t, SyntaxNode at, SyntaxNode body, List<JsonObject> o)
        { var b = Sub(body); if (b.Count > 0) o.Add(new JsonObject { ["lp"] = t, ["l"] = Line(at), ["b"] = Arr(b) }); }
        void Throw(ExpressionSyntax e, SyntaxNode at, List<JsonObject> o) =>
            o.Add(new JsonObject { ["thr"] = e is ObjectCreationExpressionSyntax oc ? oc.Type.ToString().Split('.').Last() : e == null ? "rethrow" : m.GetTypeInfo(e).Type?.Name ?? "Exception", ["x"] = e == null ? "" : Txt(e), ["l"] = Line(at) });
        string TypeName(ExpressionSyntax e) => e == null ? "" : (m.GetTypeInfo(e).Type ?? (m.GetSymbolInfo(e).Symbol as IPropertySymbol)?.Type)?.Name ?? "";

        void Sql(List<JsonObject> o, SyntaxNode at, string op, string table, string sql, string t)
        {
            var i = new JsonObject { ["c"] = x.DataNode("sql", table), ["l"] = Line(at), ["op"] = op };
            if (sql != null) i["q"] = Regex.Replace(sql, @"\s+", " ").Trim();
            if (t != null) i["r"] = t;
            o.Add(i);
        }
        static (string op, string table) ParseSql(string s)
        {
            if (s == null) return ("QUERY", "(dynamic SQL)");
            var c = Regex.Replace(Regex.Replace(s, @"--.*", ""), @"\s+", " ").Trim();
            if (!c.Contains(' ')) return ("EXEC", c);
            var ex = Regex.Match(c, @"^EXEC(?:UTE)?\s+([\w\.\[\]]+)", RegexOptions.IgnoreCase); if (ex.Success) return ("EXEC", ex.Groups[1].Value);
            foreach (var (op, rx) in new[] { ("INSERT", @"\bINSERT\s+INTO\s+([\w\.\[\]]+)"), ("MERGE", @"\bMERGE\s+(?:INTO\s+)?([\w\.\[\]]+)"), ("UPDATE", @"\bUPDATE\s+([\w\.\[\]]+)"), ("DELETE", @"\bDELETE\s+(?:FROM\s+)?([\w\.\[\]]+)"), ("SELECT", @"\bFROM\s+([\w\.\[\]]+)") })
            { var k = Regex.Match(c, rx, RegexOptions.IgnoreCase); if (k.Success) return (op, k.Groups[1].Value.Replace("[", "").Replace("]", "")); }
            return ("QUERY", "(SQL)");
        }

        void Invoke(InvocationExpressionSyntax inv, List<JsonObject> o)
        {
            var name = InvName(inv); var rec = Receiver(inv); var args = inv.ArgumentList.Arguments;
            if (name == "nameof") return;
            // EF Core: collapse a whole LINQ chain on a DbSet into one database step
            ExpressionSyntax cur = inv; string set = null; var chain = new List<string>(); string raw = null;
            while (cur != null)
            {
                cur = Strip(cur);
                if (cur is InvocationExpressionSyntax ci)
                {
                    var nm = InvName(ci); chain.Add(nm);
                    if (nm.StartsWith("FromSql")) raw = x.Str(ci.ArgumentList.Arguments.FirstOrDefault()?.Expression, m);
                    if (nm == "Set" && ci.Expression is MemberAccessExpressionSyntax { Name: GenericNameSyntax g } && Derives(m.GetTypeInfo(Receiver(ci)).Type, "DbContext")) { set = g.TypeArgumentList.Arguments[0].ToString(); break; }
                    cur = Receiver(ci);
                }
                else if (TypeName(cur) == "DbSet") { set = cur is MemberAccessExpressionSyntax sm ? sm.Name.Identifier.Text : cur.ToString(); break; }
                else if (cur is MemberAccessExpressionSyntax ma2) cur = ma2.Expression;
                else break;
            }
            if (set != null)
            {
                foreach (var a in args.Where(a => a.Expression is not AnonymousFunctionExpressionSyntax)) V(a.Expression, o);
                var op = chain.Any(c => c.StartsWith("ExecuteUpdate")) ? "UPDATE" : chain.Any(c => c.StartsWith("ExecuteDelete")) ? "DELETE" :
                    chain[0] is "Add" or "AddAsync" or "AddRange" or "AddRangeAsync" ? "track INSERT" : chain[0] is "Update" or "UpdateRange" or "Attach" ? "track UPDATE" : chain[0] is "Remove" or "RemoveRange" ? "track DELETE" : "SELECT";
                Sql(o, inv, op, set, raw ?? "EF: " + Txt(inv, 220), op == "SELECT" ? x.Sample(m.GetTypeInfo(inv).Type) : null); return;
            }

            // for a?.B() the walk has already visited a, as the left side of the ?.
            if (rec != null && inv.Expression is not MemberBindingExpressionSyntax) V(rec, o);
            var lams = new List<JsonObject>(); var hasLam = false;
            foreach (var a in args)
                if (a.Expression is AnonymousFunctionExpressionSyntax l)
                {
                    hasLam = true;
                    if (l.Body is ExpressionSyntax le) V(le, lams); else V(l.Body, lams);
                }
                else V(a.Expression, o);

            var si = m.GetSymbolInfo(inv);
            var sym = (si.Symbol ?? si.CandidateSymbols.FirstOrDefault()) as IMethodSymbol;
            var rt = rec == null ? "" : TypeName(rec);
            var inSource = sym != null && (sym.ReducedFrom ?? sym).OriginalDefinition.DeclaringSyntaxReferences.Length > 0;
            string Arg(int i) => args.Count > i ? x.Str(args[i].Expression, m) : null;
            string Gen() => (inv.Expression as MemberAccessExpressionSyntax)?.Name is GenericNameSyntax g && g.TypeArgumentList.Arguments.Count > 0 ? x.Sample(m.GetTypeInfo(g.TypeArgumentList.Arguments[^1]).Type) : null;

            if (!inSource)
            {
                // Redis: StackExchange.Redis, IDistributedCache, HybridCache
                var getOr = name.StartsWith("GetOrCreate") || name.StartsWith("GetOrSet") || name.StartsWith("GetOrAdd");
                if (rt is "IDatabase" or "IDatabaseAsync" or "ISubscriber" || Regex.IsMatch(name, @"^(String|Hash|SortedSet|Stream|Key|List|Set)(Get|Set|Delete|Increment|Decrement|Exists|Expire|Add|Remove|Range\w*|LeftPush|RightPush|LeftPop|RightPop|Members|Contains|Read\w*)(All|Entries)?(Async)?$") && !hasLam && rt is "" or "IDatabase"
                    || rt is "IDistributedCache" or "HybridCache")
                {
                    var key = args.Count == 0 ? null : Arg(0) ?? "{" + Txt(args[0].Expression, 40) + "}";
                    var it = new JsonObject { ["c"] = x.DataNode("redis", key ?? "Redis"), ["l"] = Line(inv), ["op"] = Regex.Replace(name, "Async$", "") };
                    var read = Regex.IsMatch(name, "Get|Range|Members|Pop|Read") && !name.Contains("GetDelete");
                    it["rw"] = read ? "r" : "w";
                    if (Gen() is string gt) it["r"] = gt;
                    else if (!read && args.Count > 1) it["w"] = Txt(args[1].Expression, 80);
                    if (read && it["r"] == null) it["ser"] = true;
                    if (getOr) { it["v"] = "cache" + inv.SpanStart; it["rv2"] = true; }
                    o.Add(it);
                    if (getOr) If("cache miss (" + name + ")", Line(inv), NoRet(lams), new(), o, "cache" + inv.SpanStart, true);
                    return;
                }
                // SQL: Dapper, ADO.NET, EF raw / SaveChanges
                if (Regex.IsMatch(name, @"^(Query|QueryFirst|QueryFirstOrDefault|QuerySingle|QuerySingleOrDefault|QueryMultiple|Execute|ExecuteScalar|ExecuteReader)(Async)?$") && (rt == "" || rt.EndsWith("Connection") || rt.EndsWith("Transaction")) && args.Count > 0)
                {
                    var s = Arg(0); var (op, tb) = ParseSql(s);
                    Sql(o, inv, op, tb, s, Gen() is string g0 ? (Regex.IsMatch(name, @"^Query(Async)?$") ? ListOf(g0) : g0) : null); return;
                }
                if (Regex.IsMatch(name, @"^Execute(Reader|NonQuery|Scalar)(Async)?$") && (rt == "" || rt.EndsWith("Command")))
                {
                    var scope = inv.Ancestors().FirstOrDefault(a => a is BaseMethodDeclarationSyntax or LocalFunctionStatementSyntax) ?? inv.SyntaxTree.GetRoot();
                    var s = scope.DescendantNodes().Where(z => z.SpanStart < inv.SpanStart).Select(z =>
                        z is ObjectCreationExpressionSyntax oc && oc.Type.ToString().EndsWith("Command") ? x.Str(oc.ArgumentList?.Arguments.FirstOrDefault()?.Expression, m) :
                        z is AssignmentExpressionSyntax asg && asg.Left.ToString().EndsWith("CommandText") ? x.Str(asg.Right, m) : null).LastOrDefault(z => z != null);
                    var (op, tb) = ParseSql(s); Sql(o, inv, op, tb, s, null); return;
                }
                if (name == "Fill" && rt.EndsWith("DataAdapter"))
                {
                    var scope = inv.Ancestors().FirstOrDefault(a => a is BaseMethodDeclarationSyntax) ?? inv.SyntaxTree.GetRoot();
                    var s = scope.DescendantNodes().Where(z => z.SpanStart < inv.SpanStart).Select(z =>
                        z is ObjectCreationExpressionSyntax oc && Regex.IsMatch(oc.Type.ToString(), "(DataAdapter|Command)$") ? x.Str(oc.ArgumentList?.Arguments.FirstOrDefault()?.Expression, m) :
                        z is AssignmentExpressionSyntax asg && asg.Left.ToString().EndsWith("CommandText") ? x.Str(asg.Right, m) : null).LastOrDefault(z => z != null);
                    var (op, tb) = ParseSql(s); Sql(o, inv, op, tb, s, null); return;
                }
                if (Regex.IsMatch(name, @"^(ExecuteSql|SqlQuery|ExecuteFunction$)")) { var s = Arg(0); var (op, tb) = ParseSql(s); Sql(o, inv, op, tb, s, Gen()); return; }
                if (name is "SaveChanges" or "SaveChangesAsync") { Sql(o, inv, "COMMIT", "SaveChanges", "EF: writes tracked changes in one transaction", null); return; }
                // HTTP to another service
                var hm = Regex.Match(name, @"^(Get|Post|Put|Patch|Delete)(FromJson|AsJson|String|Stream|ByteArray)?Async$");
                if (hm.Success && (rt == "HttpClient" || rt == "" && args.Count > 0 && Arg(0)?.Contains('/') == true))
                {
                    var it = new JsonObject { ["h"] = new JsonArray(hm.Groups[1].Value.ToUpper(), Arg(0) ?? "{" + Txt(args[0].Expression, 50) + "}"), ["l"] = Line(inv) };
                    if (Gen() is string gt && hm.Groups[2].Value != "AsJson") it["r"] = gt;
                    if (hm.Groups[2].Success && hm.Groups[2].Value != "AsJson") ((JsonArray)it["h"]).Add(true); // throws on 4xx/5xx
                    o.Add(it); return;
                }
                // MediatR-style dispatch
                if (name is "Send" or "Publish" or "SendAsync" or "PublishAsync" && args.Count > 0 && m.GetTypeInfo(args[0].Expression).Type is ITypeSymbol q)
                {
                    if (x.mediator.TryGetValue(Key(q), out var h)) { o.Add(new JsonObject { ["c"] = x.NodeFor(h), ["l"] = Line(inv), ["via"] = "mediator" }); return; }
                    if (q.Locations.Any(z => z.IsInSource)) x.warnings.Add($"No handler found for {q.Name} ({name} at {Path.GetFileName(inv.SyntaxTree.FilePath)}:{Line(inv)}).");
                }
                if (sym?.MethodKind == MethodKind.DelegateInvoke) { o.Add(new JsonObject { ["inv"] = true, ["l"] = Line(inv) }); return; }
                o.AddRange(NoRet(lams)); return;
            }
            if (sym.MethodKind == MethodKind.DelegateInvoke) { o.Add(new JsonObject { ["inv"] = true, ["l"] = Line(inv) }); return; }
            var target = x.Resolve(sym, out var opts);
            var c = new JsonObject { ["c"] = x.NodeFor(target), ["l"] = Line(inv) };
            if (sym.ContainingType?.TypeKind == TypeKind.Interface)
            {
                c["via"] = sym.ContainingType.Name;
                if (target.ContainingType?.TypeKind == TypeKind.Interface) x.warnings.Add($"No implementation found for {sym.ContainingType.Name}.{sym.Name}; the flow stops there.");
            }
            if (!SymbolEqualityComparer.Default.Equals(sym.ReturnType, sym.OriginalDefinition.ReturnType) && x.Sample(sym.ReturnType) is string crt) c["r"] = crt;
            if (opts > 1) c["opts"] = opts;
            if (lams.Count > 0) c["lam"] = Arr(lams);
            o.Add(c);
        }
        string ListOf(string g) { var k = g + "[]"; if (!x.samples.ContainsKey(k)) x.samples[k] = new JsonArray(x.samples[g]?.DeepClone()); return k; }
        // a return inside an inlined lambda ends the lambda, not the method
        static List<JsonObject> NoRet(List<JsonObject> l) => l.Where(i => !i.ContainsKey("ret")).ToList();
    }
}
