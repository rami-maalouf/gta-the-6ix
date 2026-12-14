-- aggregate audiences without visitor keys, raw referrers or account links.
CREATE TABLE site_activity (
  hour INTEGER NOT NULL CHECK (hour % 3600 = 0),
  site TEXT NOT NULL CHECK (site IN ('hub', 'toronto')),
  country TEXT NOT NULL CHECK (country GLOB '[A-Z][A-Z]'),
  source TEXT NOT NULL CHECK (source IN ('direct', 'internal', 'x', 'linkedin', 'google', 'instagram', 'github', 'other')),
  total INTEGER NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (hour, site, country, source)
) WITHOUT ROWID;

CREATE TABLE city_activity (
  hour INTEGER NOT NULL CHECK (hour % 3600 = 0),
  event TEXT NOT NULL CHECK (event IN ('hub_select', 'toronto_select', 'launch')),
  world TEXT NOT NULL CHECK (world IN ('toronto', 'new-york', 'san-francisco', 'dubai', 'beirut', 'calgary')),
  country TEXT NOT NULL CHECK (country GLOB '[A-Z][A-Z]'),
  total INTEGER NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (hour, event, world, country)
) WITHOUT ROWID;
