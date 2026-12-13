-- Product photo for each BOM row, found automatically from the part's product link.
-- '' = not looked up yet, 'none' = looked up and nothing found, otherwise the image's web address.
alter table public.parts add column image_url text not null default '';
