using System.Data;
using Dapper;
using Shop.Contracts;
var app = WebApplication.CreateBuilder(args).Build();
var prices = app.MapGroup("/prices");
prices.MapGet("/{sku}", async (string sku, IDbConnection conn) =>
{
    var quote = await conn.QueryFirstOrDefaultAsync<PriceQuote>("SELECT Sku, UnitPrice, Currency FROM pricing.Prices WHERE Sku = @sku", new { sku });
    return quote is null ? Results.NotFound() : Results.Ok(quote);
});
app.Run();
