namespace Shop.Contracts;
public record OrderDto(int OrderId, string CustomerName, string Status, decimal Total, List<OrderLineDto> Lines);
public record OrderLineDto(string Sku, int Quantity, decimal UnitPrice);
public record CreateOrderRequest(int CustomerId, List<NewLine> Lines);
public record NewLine(string Sku, int Quantity);
public record PriceQuote(string Sku, decimal UnitPrice, string Currency);
public class OrderNotFoundException(int id) : Exception($"Order {id} not found");
