# Flowmap

Maps data flow from React, through .NET, to Redis and SQL, and writes one interactive HTML file.
It reads source code only. It doesn't run your app, call the network or use AI, so mapping costs no tokens.

## Summary

What you can do in the generated page:

- Pick a UI event, API endpoint or background worker, then play or step through its flow.
- Follow the data from React through each .NET project to the Redis key or SQL table, with the payload, SQL,
  and file and line at each step.
- Switch branches, such as cache hit or miss, or simulate a SQL, Redis or HTTP failure.
- Edit the sample data and see it carried through the flow.
- Find a flow by page, route, function, file, table or Redis key. Press `/` or Ctrl+K to jump to the search box.
- See which endpoints the UI reaches and which API calls the map is missing, under Coverage.

What is in this folder:

| Item | Purpose |
|---|---|
| `demo.html` | Finished example for a made-up shop system. Open it first. |
| `flowmap.mjs` | The command you run. Links React calls to .NET endpoints and writes the page. |
| `ui-scan.mjs` | Reads the React code. |
| `extractor/` | Reads the .NET code. Built automatically on the first run. |
| `viewer.html` | Empty page template the results are placed into. |
| `sample/` | Source code of the made-up shop system, for a test run. |

Status: tested on small made-up codebases on Linux, and on Windows with a real .NET 10 and React app. Larger production repositories
may still show gaps. See "Fix gaps".

## Quick start

1. Unzip the folder anywhere outside your repositories.
2. Open `demo.html` in a browser to see what to expect.
3. Open a terminal in this folder and check the tools: `dotnet --version` (8 or later) and `node --version` (18 or later).
4. Try the sample: `node flowmap.mjs --api sample/api --ui sample/ui --out sample.html`
5. Run it on your own code, as shown under "Run it".
6. Open the HTML file it wrote, then read the `.report.txt` file for anything it couldn't link.

## Requirements

- .NET SDK 8 or later (no NuGet downloads needed)
- Node 18 or later
- TypeScript, normally already in the React project's `node_modules`. If it isn't: `npm install typescript@5` in this folder.

## Mixing .NET Framework and .NET 8+

Point `--api` at a folder that holds both kinds, or repeat `--api` for each. Each project is detected on its own.

The .NET 8+ SDK is only needed to run this tool. Your 4.8 projects are read, not built, and nothing in them changes.

Supported in 4.8 projects: Web API 2 and MVC 5 (attribute routes, `RoutePrefix`, convention routes, areas), EF6, Dapper,
`SqlCommand`, `SqlDataAdapter`, StackExchange.Redis, and registrations in Unity, Autofac, Ninject and Castle Windsor.

For projects that use `packages.config`, run `nuget restore` or build once in Visual Studio first, so the `packages` folder exists.

## Run it

    node flowmap.mjs --api C:\src\MyApi --ui C:\src\my-ui --title "My system" --out flowmap.html

- Repeat `--api` or `--ui` for each extra repository.
- Run `dotnet restore` on the .NET 8+ code first if you can. Library calls are then matched by type, not by name.

It writes two files:

- `flowmap.html`: open in any browser. It contains function names, file paths, SQL text and conditions from your code, so share it as you would the code.
- `flowmap.report.txt`: anything it couldn't link, then a coverage section.

## Coverage

Shown when you pass `--ui`, in the report and on the page's Coverage tab:

- **API calls no flow reaches:** calls found in the UI code that aren't in the map. These are likely gaps in the tool.
- **Calls that could not be followed:** API functions that look used, but the type of the object they are called on is unknown.
- **API functions with no caller:** probably unused, common in generated clients.
- **Endpoints no UI flow reaches:** often used by other apps, server-rendered pages or jobs.

Point `--api` at the folder that contains every project, not only the web project. The report warns when a referenced project is outside it.

## NSwag and Next.js

- NSwag TypeScript clients (Fetch and Axios templates) are followed, including calls made through their generated interfaces.
- Next.js: async server components, server actions, `generateMetadata`, `getServerSideProps` and similar are followed.
- Next.js route handlers (`app/**/route.ts`, `pages/api`) get their own flows, but UI calls to them are not linked.

## Fix gaps

Create `overrides.json`, include only the sections you need, and add `--overrides overrides.json`:

    {
      "implementations": { "IOrderCache": "RedisOrderCache" },
      "routes": { "GET /gateway/orders/{id}": "GET /api/orders/{id}" },
      "samples": { "OrderDto": { "orderId": 7, "status": "Shipped" } }
    }

- `implementations`: which class to use for an interface.
- `routes`: left side exactly as the report prints it, right side the real endpoint.
- `samples`: replaces the generated sample for a type.

## Optional: low-cost AI prompt for the gaps

> Read only flowmap.report.txt. For each "No endpoint matched" or "implementations" line, search for the one
> route or registration that resolves it. Do not read whole files or explore the repository. Write
> overrides.json in the format shown in README.md, then rerun the command with --overrides. Reply with only
> the first line of the new report.

## Known limits

- Payloads are generated from your C# types. They are not real data.
- Branches start on a best guess at the normal route. Change them under Paths.
- Not followed: middleware and filters, message queues, Redis pub/sub subscribers, SignalR, GraphQL, gRPC, Refit, WCF, ASMX, Web Forms,
  `WebClient`, `HttpWebRequest`, RestSharp, assembly-scanning registrations,
  reflection, database triggers and code inside stored procedures.
- Parallel calls (`Task.WhenAll`) are shown one after another. Loops are shown once.
- An uncaught API exception is shown as a 500, even if your middleware maps it to something else.

## Tests

In this folder:

    npm install typescript@5 --no-save
    node --test tests/flowmap.test.mjs

The tests scan small React examples in `tests/ui/patterns` and check that each one's API address is reached by a flow, and only by its own. To cover a new pattern, add a file there with an address of its own. `tests/ui/unused` checks that mutations nothing starts are listed as unused. The bundled sample is also run from start to finish if the .NET SDK is installed.
