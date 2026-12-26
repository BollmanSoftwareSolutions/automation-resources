using System.Net.Http.Json;
using System.Text.Json;
using Shop.Contracts;
using Shop.Data;
using StackExchange.Redis;
namespace Shop.Services;
public interface IOrderService { Task<OrderDto?> GetOrderAsync(int id); Task<OrderDto> CreateAsync(CreateOrderRequest request); Task CancelAsync(int id); }
public interface IOrderCache { Task<OrderDto?> GetAsync(int id); Task SetAsync(OrderDto order); Task RemoveAsync(int id); }
public interface IPricingClient { Task<PriceQuote?> GetPriceAsync(string sku); }
public static class CacheKeys { public static string Order(int id) => $"order:{id}"; }
public class RedisOrderCache(IConnectionMultiplexer mux) : IOrderCache
{
    private readonly IDatabase _redis = mux.GetDatabase();
    public async Task<OrderDto?> GetAsync(int id)
    {
        var json = await _redis.StringGetAsync(CacheKeys.Order(id));
        return json.IsNullOrEmpty ? null : JsonSerializer.Deserialize<OrderDto>(json!);
    }
    public Task SetAsync(OrderDto order) => _redis.StringSetAsync(CacheKeys.Order(order.OrderId), JsonSerializer.Serialize(order), TimeSpan.FromMinutes(5));
    public Task RemoveAsync(int id) => _redis.KeyDeleteAsync(CacheKeys.Order(id));
}
public class PricingClient(HttpClient http) : IPricingClient
{
    public Task<PriceQuote?> GetPriceAsync(string sku) => http.GetFromJsonAsync<PriceQuote>($"prices/{sku}");
}
public class NullOrderCache : IOrderCache
{
    public Task<OrderDto?> GetAsync(int id) => Task.FromResult<OrderDto?>(null);
    public Task SetAsync(OrderDto order) => Task.CompletedTask;
    public Task RemoveAsync(int id) => Task.CompletedTask;
}
public class OrderService(IOrderRepository repo, IOrderCache cache, IPricingClient pricing) : IOrderService
{
    public async Task<OrderDto?> GetOrderAsync(int id)
    {
        var cached = await cache.GetAsync(id);
        if (cached is not null) return cached;

        var row = await repo.GetAsync(id);
        if (row is null) return null;

        var lines = await repo.GetLinesAsync(id);
        var dto = OrderMapper.ToDto(row, lines);
        await cache.SetAsync(dto);
        return dto;
    }
    public async Task<OrderDto> CreateAsync(CreateOrderRequest request)
    {
        if (request.Lines.Count == 0) throw new ArgumentException("An order needs at least one line");
        decimal total = 0;
        foreach (var line in request.Lines)
        {
            var quote = await pricing.GetPriceAsync(line.Sku) ?? throw new InvalidOperationException("No price for " + line.Sku);
            total += quote.UnitPrice * line.Quantity;
        }
        var id = await repo.AddAsync(new OrderEntity { CustomerId = request.CustomerId, Total = total });
        return (await GetOrderAsync(id))!;
    }
    public async Task CancelAsync(int id)
    {
        await repo.CancelAsync(id);
        await cache.RemoveAsync(id);
    }
}
public static class OrderMapper
{
    public static OrderDto ToDto(OrderRow row, IEnumerable<OrderLineDto> lines) => new(row.OrderId, row.CustomerName, row.Status, row.Total, lines.ToList());
}
