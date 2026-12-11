-- Spreadsheet-style tabs (Robot, Outreach, Business, Competition, ...). Existing parts land in Robot.
alter table public.parts add column section text not null default 'Robot' check (length(trim(section)) > 0);
create index parts_section_idx on public.parts (section);
