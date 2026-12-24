using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pakpost.Infrastructure.Persistence;

#nullable disable
namespace Pakpost.Infrastructure.Persistence.Migrations;
[DbContext(typeof(PakpostDbContext))]
[Migration("20261223120000_ProtocolLibraryRevisions")]
public sealed class ProtocolLibraryRevisions : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(name: "protocol_library_revisions", schema: "collection",
            columns: table => new
            {
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                Protocol = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                Revision = table.Column<int>(type: "integer", nullable: false),
                MasterKeyId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                WrappedKey = table.Column<string>(type: "text", nullable: false),
                Ciphertext = table.Column<string>(type: "text", nullable: false),
                ArchivedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_protocol_library_revisions", x => new { x.WorkspaceId, x.Protocol, x.Revision });
                table.ForeignKey("FK_protocol_library_revisions_protocol_libraries", x => new { x.WorkspaceId, x.Protocol },
                    principalSchema: "collection", principalTable: "protocol_libraries", principalColumns: new[] { "WorkspaceId", "Protocol" }, onDelete: ReferentialAction.Cascade);
            });
    }
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DO $$ BEGIN IF EXISTS (SELECT 1 FROM collection.protocol_library_revisions) THEN RAISE EXCEPTION 'Export protocol revision history before rollback'; END IF; END $$;");
        migrationBuilder.DropTable(name: "protocol_library_revisions", schema: "collection");
    }
}
