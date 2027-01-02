using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BIDADYUManagement.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class TitlesAndTicketCategories : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Areas",
                table: "Users",
                type: "TEXT",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Title",
                table: "Users",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Category",
                table: "Notifications",
                type: "TEXT",
                nullable: true);

            migrationBuilder.Sql("UPDATE Users SET Title = 'Bilgi İşlem Daire Başkan Vekili' WHERE Username = 'admin'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Areas",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "Title",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "Category",
                table: "Notifications");
        }
    }
}
