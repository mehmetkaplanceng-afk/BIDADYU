using BIDADYUManagement.Api;

var app = await ServerApp.CreateAsync(WebApplication.CreateBuilder(args));
app.Run();
