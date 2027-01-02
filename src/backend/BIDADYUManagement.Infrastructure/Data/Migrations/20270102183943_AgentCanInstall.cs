using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BIDADYUManagement.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AgentCanInstall : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CanInstall",
                table: "Agents",
                type: "INTEGER",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CanInstall",
                table: "Agents");
        }
    }
}
