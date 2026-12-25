# Microsoft SQL Server review guidance

**Applies to:** `*.sql`, `*.sqlproj`, migration files, and SQL embedded in application code

Before reviewing, identify the target (SQL Server version and edition, Azure SQL Database, or Managed Instance), the database compatibility level, the migration tool, and how scripts are deployed (once, repeatedly, or by comparing schemas). Look in the config, the `DSP` and compatibility settings in the `.sqlproj`, connection setup, and existing scripts. Do not suggest features the target does not support. If the target is unclear, say so under **Review limitations**.

If the SQL is clearly for another database engine, say so and apply only the checks that are not specific to SQL Server.

## Validation commands

Use these only when the config, CI pipeline, and repository docs do not define the check.

| Check | Command |
| --- | --- |
| Build | `dotnet build <project>.sqlproj` for SDK-style SQL projects. Older projects need MSBuild with SQL Server Data Tools. |
| Lint | `sqlfluff lint <path> --dialect tsql`, if the repository uses SQLFluff |
| Tests | The repository's database test command, such as tSQLt |

- Never run scripts or migrations against a shared, staging, or production database. Use only a disposable local database, such as LocalDB or a container, that the repository already defines.
- Before running a command, check which database its connection string points to. If you cannot tell, mark the check **Not run**.

## What to check

### Correctness

- `NOT IN` with a subquery that can return `NULL`, which returns no rows. Use `NOT EXISTS`.
- `= NULL` or `<> NULL` instead of `IS NULL` or `IS NOT NULL`, and `<>` filters that silently leave out `NULL` rows.
- A `WHERE` condition on the right-hand table of a `LEFT JOIN` that turns it into an inner join.
- Joins that multiply rows and inflate `SUM` or `COUNT`, or `DISTINCT` used to hide the duplicates.
- `UPDATE` or `DELETE` with a missing or incomplete `WHERE` clause or join.
- `TOP` or `OFFSET ... FETCH` without an `ORDER BY` that gives a unique order.
- `BETWEEN` on date and time values, which can miss or double-count the end of the range. Use `>= start AND < end`.
- Integer division, implicit rounding, and truncated strings. Store money in exact types, not `FLOAT` or `REAL`.
- `INSERT` without a column list, and `SELECT *` in views, procedures, or application queries.
- Triggers that assume `inserted` or `deleted` holds one row.
- `@@IDENTITY`, which can return a value created by a trigger. Use `SCOPE_IDENTITY()` or `OUTPUT`.
- `VARCHAR` or `NVARCHAR` without a length, which means 1 character in a declaration and 30 in `CAST` or `CONVERT`.
- `ISNULL` where the first argument's type is shorter and truncates the replacement. `COALESCE` does not have this behavior.
- Unicode text stored in `VARCHAR`, or literals for `NVARCHAR` columns without the `N` prefix.
- `GETDATE()` or `DATETIME` in new code where `SYSUTCDATETIME()`, `DATETIME2`, or `DATETIMEOFFSET` is needed.

### Security

- SQL built by concatenating input, in application code or in dynamic SQL. Use parameters, with `sp_executesql` for dynamic SQL.
- Dynamic object names that are not checked against an allowed list and quoted with `QUOTENAME`.
- Permissions broader than needed, such as `db_owner`, `sysadmin`, `CONTROL`, or grants to `public`.
- Queries on multi-tenant data that do not filter by tenant.
- Credentials or real personal data in scripts and seed data.
- `EXECUTE AS OWNER`, `TRUSTWORTHY ON`, or cross-database ownership chaining added without a clear need.

### Performance

State the query and the expected data size. If the size is unknown, raise a **Question**.

- Functions or calculations on an indexed column in a filter or join, such as `WHERE YEAR(CreatedAt) = 2026`. Use a range.
- Parameter types that do not match the column and force a conversion, such as `NVARCHAR` parameters against `VARCHAR` columns. In .NET, `AddWithValue` and Dapper string parameters default to `NVARCHAR`.
- `LIKE '%text'` searches on large tables.
- New filters, joins, or foreign keys without a supporting index, and new indexes that duplicate an existing one.
- Cursors or loops where one set-based statement would work.
- Scalar functions evaluated for each row. SQL Server 2019 and later can inline some of them at compatibility level 150 or higher.
- Multi-statement table-valued functions where an inline one would work.
- Table variables holding many rows. Use a temporary table when row estimates matter.
- Optional filters such as `(@Id IS NULL OR Id = @Id)` in one cached plan. Consider `OPTION (RECOMPILE)` or parameterized dynamic SQL.
- Queries sensitive to parameter sniffing, where typical values return very different row counts.
- Index or join hints with no stated reason.
- Frequent queries that cause key lookups on many rows. Consider `INCLUDE` columns, and weigh the write cost.
- Queries that can return an unbounded number of rows.

### Transactions and concurrency

- Related writes that are not in one transaction, or error paths that leave a transaction open.
- "Check, then insert or update" logic that fails when two sessions run it at once. Use a unique constraint and handle the conflict, or use `UPDLOCK` with `HOLDLOCK`.
- Long transactions, and large updates or deletes that should run in batches.
- Tables updated in a different order from existing code, which can cause deadlocks.
- `NOLOCK` or `READ UNCOMMITTED` where dirty, missing, or duplicate rows would matter.
- Multi-statement transactions without `SET XACT_ABORT ON` and `TRY...CATCH` that rolls back and rethrows with `THROW`.
- `MERGE` used as an upsert without `HOLDLOCK` on the target.
- Lock escalation from statements that change thousands of rows. Batch them.
- Procedures without `SET NOCOUNT ON`, where the repository's other procedures use it.

### Schema design

- Missing primary keys, foreign keys, or `NOT NULL`, `UNIQUE`, and `CHECK` constraints for rules the data must follow.
- Types or lengths that do not fit the data, or that differ from the same column elsewhere.
- Date and time columns with no clear time zone.
- `ON DELETE CASCADE` that can remove more than intended.
- Wide or random clustered keys, such as `NEWID()`, on large tables with many inserts.
- `UNIQUE` constraints on nullable columns, which allow only one `NULL`. Use a filtered unique index if several are valid.
- System-generated constraint names, which differ between environments and make later migrations harder.
- Objects created or referenced without a schema name, such as `dbo`.
- Names that do not follow the existing schema.

### Migrations and deployment

- Dropped, renamed, or narrowed columns and tables that lose data or break the application version still running. Split the change: add, copy the data, switch the code, then remove.
- A `NOT NULL` column added to a table with rows, without a default or a step that fills it in.
- Index builds and column changes that block a large table. Consider `ONLINE = ON` where the edition supports it, such as Enterprise or Azure SQL.
- Constraints added or re-enabled with `NOCHECK`, which leaves them untrusted. Use `WITH CHECK CHECK CONSTRAINT`.
- `sp_rename`, which does not update procedures, views, or other code that uses the old name.
- Missing `GO` where a statement must start its own batch, or variables used across a `GO`. `GO` is understood by tools such as `sqlcmd`, not by the server or `SqlCommand`.
- `DROP` and `CREATE` of a procedure or view, which loses its permissions. Use `CREATE OR ALTER`.
- For `.sqlproj` deployments, renames missing from the refactor log. The deployment can drop and recreate the object and lose data.
- Edits to a migration that has already been applied. Add a new one.
- Scripts that can run more than once but are not safe to repeat.
- No rollback or recovery plan for a destructive change.
- Views, procedures, reports, or application code that still use a changed object. Search the repository for its name.

### Tests

- New procedures, functions, or complex queries without tests for `NULL`, empty, duplicate, and boundary data.
- Tests that depend on existing data or on row order that is not specified.
