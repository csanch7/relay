using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Relay.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class AddSqsAttemptClaim : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "AttemptClaimExpiresAtUtc",
                table: "Deliveries",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "AttemptClaimId",
                table: "Deliveries",
                type: "uuid",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AttemptClaimExpiresAtUtc",
                table: "Deliveries");

            migrationBuilder.DropColumn(
                name: "AttemptClaimId",
                table: "Deliveries");
        }
    }
}
