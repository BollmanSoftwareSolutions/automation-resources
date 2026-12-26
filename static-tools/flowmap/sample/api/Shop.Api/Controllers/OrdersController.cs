using Microsoft.AspNetCore.Mvc;
using Shop.Contracts;
using Shop.Services;
namespace Shop.Api.Controllers;
[ApiController]
[Route("api/[controller]")]
public class OrdersController(IOrderService orders) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<ActionResult<OrderDto>> Get(int id)
    {
        var order = await orders.GetOrderAsync(id);
        if (order is null) return NotFound();
        return Ok(order);
    }
    [HttpPost]
    public async Task<ActionResult<OrderDto>> Create(CreateOrderRequest request)
    {
        try
        {
            var order = await orders.CreateAsync(request);
            return CreatedAtAction(nameof(Get), new { id = order.OrderId }, order);
        }
        catch (ArgumentException ex) { return BadRequest(ex.Message); }
    }
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Cancel(int id) { await orders.CancelAsync(id); return NoContent(); }
}
