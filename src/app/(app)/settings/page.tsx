"use client";
import { Download } from "lucide-react";
import { CrabGame } from "@/components/CrabGame";
import { CsvImport } from "@/components/CsvImport";
import { useData } from "@/components/DataProvider";
import { Button, Card, PageHeader, Td, Th } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { bomExportRows } from "@/lib/importer";
import type { Role } from "@/lib/types";

const ROLE_HELP: Record<Role, string> = {
  student: "View BOM, submit requests",
  captain: "Approve requests, edit BOM, carts, payments",
  mentor: "Everything, incl. budget, deletes and roles",
};

export default function SettingsPage() {
  const { me, profiles, isStaff, isMentor, setRole, parts } = useData();

  return (
    <div className="flex min-h-[calc(100dvh-8.5rem)] flex-col sm:min-h-[calc(100dvh-9.5rem)] lg:min-h-[calc(100dvh-4rem)]">
      <PageHeader title="Settings" subtitle="Account, team roles and spreadsheet data." />

      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card className="p-5">
          <h2 className="mb-3 text-[15px] font-semibold">Your account</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Name</dt>
            <dd>{me?.name}</dd>
            <dt className="text-muted">Email</dt>
            <dd className="truncate">{me?.email}</dd>
            <dt className="text-muted">Role</dt>
            <dd className="capitalize">{me?.role}</dd>
          </dl>
          <p className="mt-3 text-xs text-muted">{me && ROLE_HELP[me.role]}</p>
        </Card>

        {isStaff && (
          <Card className="overflow-hidden">
            <div className="px-5 py-4">
              <h2 className="text-[15px] font-semibold">Team members</h2>
              <p className="text-xs text-muted">{isMentor ? "Mentors assign roles. Changes take effect on the member's next page load." : "Only mentors can change roles."}</p>
            </div>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Email</Th>
                    <Th>Role</Th>
                  </tr>
                </thead>
                <tbody>
                  {profiles.map((p) => (
                    <tr key={p.id}>
                      <Td>{p.name}</Td>
                      <Td className="text-muted">{p.email}</Td>
                      <Td>
                        {isMentor && p.id !== me?.id ? (
                          <select
                            value={p.role}
                            aria-label={`Role for ${p.name}`}
                            onChange={(e) => confirm(`Make ${p.name} a ${e.target.value}?`) && setRole(p.id, e.target.value as Role)}
                            className="py-1 text-xs"
                          >
                            <option value="student">Student</option>
                            <option value="captain">Captain</option>
                            <option value="mentor">Mentor</option>
                          </select>
                        ) : (
                          <span className="capitalize">{p.role}</span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      {isStaff && (
        <Card className="mt-4 p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold">Import BOM from CSV</h2>
              <p className="text-xs text-muted">Column names, currency symbols, blank cells and quoted commas are handled. Nothing is imported until you confirm.</p>
            </div>
            <Button onClick={() => downloadCsv("crabbots-bom-full.csv", bomExportRows(parts))}>
              <Download className="size-4" /> Export full BOM
            </Button>
          </div>
          <CsvImport />
        </Card>
      )}
      <div className="mt-auto mb-6 pt-16">
        <CrabGame />
      </div>
    </div>
  );
}
