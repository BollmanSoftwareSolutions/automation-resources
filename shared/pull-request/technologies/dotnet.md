# .NET review guidance

**Applies to:** `*.cs`, `*.csproj`, `*.sln`, `*.slnx`, `*.props`, `*.targets`, `*.razor`, `*.cshtml`, `global.json`, `appsettings*.json`

Before reviewing, check the target framework, C# language version, nullable setting, and analyzer settings in the project files, `Directory.Build.props`, and `.editorconfig`. Do not suggest APIs or syntax the project cannot use.

## Validation commands

Use these only when the config, CI pipeline, and repository docs do not define the check.

| Check | Command |
| --- | --- |
| Setup | `dotnet restore` (add `--locked-mode` if `packages.lock.json` is committed) |
| Build | `dotnet build --no-restore` |
| Tests | `dotnet test --no-build` |
| Lint and format | `dotnet format --verify-no-changes --no-restore` |
| Dependency audit | `dotnet list package --vulnerable --include-transitive` |
| EF Core migrations | `dotnet ef migrations has-pending-model-changes` (EF Core 8 or later, if the tool is installed) |

- Report new compiler and analyzer warnings, even when the build succeeds.
- The dependency audit can exit with code 0 when it finds vulnerabilities. Read the output.
- Do not run `dotnet ef database update`.

## What to check

### Async and concurrency

- Blocking on async code with `.Result`, `.Wait()`, or `.GetAwaiter().GetResult()`.
- `async void` outside event handlers. Its exceptions cannot be caught by the caller.
- Tasks that are neither awaited nor deliberately handled.
- A `CancellationToken` that is accepted but not passed on.
- Shared mutable state in singletons, static fields, or `Parallel` and `Task.WhenAll` work without synchronization.
- Concurrent use of one `DbContext`. It is not thread-safe.

### Dependency injection and lifetimes

- Singletons that capture scoped services, such as a `DbContext`. Hosted services need to create a scope.
- New services that are not registered, or are registered with the wrong lifetime.
- `new HttpClient()` for each request, instead of `IHttpClientFactory` or a long-lived client with `PooledConnectionLifetime` set.
- `IDisposable` or `IAsyncDisposable` objects the code creates but does not dispose. Do not dispose objects the container owns.

### Access token reuse

When the code calls another service with an access token, check that it reuses the token until shortly before it expires. Requesting a token for every call adds latency and can cause throttling by the identity provider.

- A token requested on every call, or in a transient or scoped service or `DelegatingHandler` that does not use a longer-lived cache.
- MSAL or `Azure.Identity` clients created for each call. Their in-memory token caches usually belong to the instance, so reuse the `IConfidentialClientApplication` or `TokenCredential`.
- A custom cache next to a library that already caches tokens.
- A hard-coded cache duration. Use the expiry returned with the token (`expires_in` or `ExpiresOn`), minus a small margin for clock skew and request time.
- No protection against many concurrent callers refreshing an expired token at once.
- A cache key that leaves out anything that changes the token: tenant, client, scope or audience, and the user for delegated tokens. A shared user token is a **Blocking** security finding.
- A cached token that is still used after the service rejects it with a 401. Refresh it and retry once, not in a loop.
- Tokens cached in plain text in a shared store, or written to logs.

Do not ask for reuse where the token is single-use or the provider requires a new one for each request.

### Immutability

Prefer immutable objects in new and changed code when nothing requires mutation. Look for:

- DTOs, messages, options, and value objects with `set` accessors that nothing uses after construction. Use a `record`, `init` accessors, or get-only properties, with `required` where the language version supports it.
- Fields assigned only in the constructor that are not `readonly`, and mutable `struct` types. Use `readonly struct` or `readonly record struct`.
- Public properties and return values that expose an internal `List<T>`, `Dictionary<TKey, TValue>`, or array. Expose `IReadOnlyList<T>` or similar. This is only a read-only view: copy the data or use an immutable collection if the caller must not see later changes.
- Methods that modify their arguments when they could return a new value, such as with a `with` expression.
- Records treated as deeply immutable. `with` makes a shallow copy, so nested mutable objects are shared.

Do not ask for immutability where:

- A framework needs mutation, such as EF Core entities that are tracked and updated, or two-way UI binding.
- Copying would be costly in a hot path, or the object is a builder or local accumulator.
- It would require rewriting code the branch does not otherwise change.

Do not suggest `record` for EF Core entities. Its value equality conflicts with tracking by reference.

Rate these **Minor**, unless the mutation causes a bug, such as shared state changed across threads, or breaks a written repository standard.

### Nullability and errors

- The `!` operator or `#pragma warning disable` used to hide a real null path.
- `First()`, `Single()`, indexers, or `Value` on data that can be missing.
- Empty or overly broad `catch` blocks, and `throw ex;`, which resets the stack trace.
- `OperationCanceledException` handled or logged as a failure when cancellation is expected.

### Entity Framework Core and data access

- Queries inside loops, or lazy loading that causes one query per row.
- `ToList()` or `AsEnumerable()` before filtering, which moves the work into memory.
- Unbounded queries that need paging. `Skip` and `Take` need a stable `OrderBy`.
- Read-only queries that track entities without a reason.
- SQL built by concatenation or interpolation in `FromSqlRaw`, `ExecuteSqlRaw`, or ADO.NET. `FromSql` and `FromSqlInterpolated` parameterize interpolated values.
- `ExecuteUpdate` and `ExecuteDelete` run immediately, outside `SaveChanges` and its change tracking.
- Migrations that lose data, lock large tables, or break the version still running during deployment. Check that the model snapshot matches.

### ASP.NET Core

- Endpoints with missing or incorrect authorization, including checks that the user may access the specific record.
- Input that is not validated. Minimal APIs and controllers without `[ApiController]` do not reject an invalid model automatically.
- Entities bound directly from requests, which allows over-posting, or returned directly, which exposes internal fields.
- Middleware in the wrong order, such as authorization before authentication.
- Changed routes, status codes, or JSON property names that break existing clients.

### Correctness details

- Money stored as `double` or `float` instead of `decimal`.
- `DateTime.Now` where UTC or `DateTimeOffset` is needed.
- Parsing, formatting, or comparing machine-readable strings without `CultureInfo.InvariantCulture` or an explicit `StringComparison`.
- An `IEnumerable` enumerated more than once when it is a query or has side effects.
- `Equals` overridden without `GetHashCode`, or mutable fields used in a hash code.

### Configuration, logging, and packages

- Secrets in `appsettings*.json` or source code.
- New settings with no default, validation, or entry for each environment.
- Interpolated log messages instead of message templates, and personal data or tokens in logs.
- Package versions set in a project that uses central package management (`Directory.Packages.props`).

### Tests

- `async void` tests, or async assertions that are not awaited. Both can pass without checking anything.
- Real delays or the system clock where `TimeProvider` or another clock abstraction would work.
- The EF Core in-memory provider used to prove relational behavior. It does not enforce constraints or run SQL.
