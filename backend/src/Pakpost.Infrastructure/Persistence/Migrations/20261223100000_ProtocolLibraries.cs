using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pakpost.Infrastructure.Persistence;

#nullable disable
namespace Pakpost.Infrastructure.Persistence.Migrations;
[DbContext(typeof(PakpostDbContext))]
[Migration("20261223100000_ProtocolLibraries")]
public sealed class ProtocolLibraries : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(name: "protocol_libraries", schema: "collection",
            columns: table => new
            {
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                Protocol = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                Revision = table.Column<int>(type: "integer", nullable: false),
                MasterKeyId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                WrappedKey = table.Column<string>(type: "text", nullable: false),
                Ciphertext = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_protocol_libraries", x => new { x.WorkspaceId, x.Protocol });
                table.ForeignKey("FK_protocol_libraries_workspaces_WorkspaceId", x => x.WorkspaceId,
                    principalSchema: "organization", principalTable: "workspaces", principalColumn: "Id", onDelete: ReferentialAction.Cascade);
            });
    }
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DO $$ BEGIN IF EXISTS (SELECT 1 FROM collection.protocol_libraries) THEN RAISE EXCEPTION 'Export protocol libraries before rollback'; END IF; END $$;");
        migrationBuilder.DropTable(name: "protocol_libraries", schema: "collection");
    }
}
