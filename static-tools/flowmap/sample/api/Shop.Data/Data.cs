using System.Data;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Shop.Contracts;
namespace Shop.Data;
public class OrderRow { public int OrderId { get; set; } public string CustomerName { get; set; } = ""; public string Status { get; set; } = ""; public decimal Total { get; set; } }
public class OrderEntity { public int OrderId { get; set; } public int CustomerId { get; set; } public string Status { get; set; } = "Open"; public decimal Total { get; set; } }
public class ShopDb(DbContextOptions<ShopDb> o) : DbContext(o) { public DbSet<OrderEntity> Orders { get; set; } }
public interface IOrderRepository
{
    Task<OrderRow?> GetAsync(int orderId);
    Task<IEnumerable<OrderLineDto>> GetLinesAsync(int orderId);
    Task<int> AddAsync(OrderEntity order);
    Task CancelAsync(int orderId);
}
public class SqlOrderRepository(IDbConnection conn, ShopDb db) : IOrderRepository
{
    const string GetSql = @"SELECT o.OrderId, c.Name AS CustomerName, o.Status, o.Total
                            FROM dbo.Orders o JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
                            WHERE o.OrderId = @orderId";
    public async Task<OrderRow?> GetAsync(int orderId) =>
        await conn.QuerySingleOrDefaultAsync<OrderRow>(GetSql, new { orderId });
    public async Task<IEnumerable<OrderLineDto>> GetLinesAsync(int orderId)
        => await conn.QueryAsync<OrderLineDto>("SELECT Sku, Quantity, UnitPrice FROM dbo.OrderLines WHERE OrderId = @orderId", new { orderId });
    public async Task<int> AddAsync(OrderEntity order)
    {
        db.Orders.Add(order);
        await db.SaveChangesAsync();
        return order.OrderId;
    }
    public async Task CancelAsync(int orderId)
    {
        await conn.ExecuteAsync("dbo.usp_CancelOrder", new { orderId }, commandType: CommandType.StoredProcedure);
    }
}
