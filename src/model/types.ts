// Core genealogical data model. Mirrors GEDCOM concepts so import/export is lossless.

export type Sex = 'M' | 'F' | 'U';

/** A raw GEDCOM sub-structure we don't interpret; preserved for round-trip export. */
export interface GedNode {
  tag: string;
  value?: string;
  xref?: string;
  children?: GedNode[];
}

export interface GEvent {
  id: string;
  /** GEDCOM tag (BIRT, DEAT, MARR, OCCU...) or 'EVEN' for custom events. */
  type: string;
  /** Free label for custom events (GEDCOM TYPE). */
  label?: string;
  /** GEDCOM-style date phrase, e.g. "27 SEP 1863", "ABT 1726", "BET 1800 AND 1810". */
  date?: string;
  place?: string;
  /** Value of the event (occupation title, cause of death, ...). */
  value?: string;
  cause?: string;
  note?: string;
  /** Free-text citations. */
  sources?: string[];
  extra?: GedNode[];
}

export interface Person {
  id: string;
  sex: Sex;
  given: string;
  surname: string;
  prefix?: string;
  suffix?: string;
  nickname?: string;
  marriedName?: string;
  /** Extra names (aliases, birth names...) as "Given /Surname/". */
  altNames?: string[];
  deceased: boolean;
  events: GEvent[];
  bio?: string;
  note?: string;
  email?: string;
  photos: string[];
  /** id of the photo used as avatar */
  photo?: string;
  /** Families in which this person is a child (with pedigree type). */
  famc: { fam: string; pedi?: 'birth' | 'adopted' | 'foster' | 'step' }[];
  /** Families in which this person is a partner, in order. */
  fams: string[];
  sources?: string[];
  extra?: GedNode[];
  created: number;
  updated: number;
}

export type RelType = 'married' | 'partner' | 'divorced' | 'separated' | 'engaged' | 'widowed' | 'unknown';

export interface Family {
  id: string;
  husb?: string;
  wife?: string;
  children: string[];
  rel: RelType;
  events: GEvent[];
  note?: string;
  extra?: GedNode[];
}

export interface PhotoMeta {
  id: string;
  name: string;
  /** small square thumbnail data URL used for avatars */
  thumb: string;
  w: number;
  h: number;
  caption?: string;
  date?: string;
  place?: string;
}

/** Geographic position of a place name (key = place text as typed in events). */
export interface PlaceGeo {
  lat?: number;
  lon?: number;
  /** label returned by the geocoder, for display */
  label?: string;
  /** country, for grouping */
  country?: string;
  src: 'ged' | 'auto' | 'manual' | 'none';
}

export interface TreeMeta {
  id: string;
  name: string;
  rootId?: string;
  homeId?: string;
  created: number;
  updated: number;
  count: number;
  /** Header records / submitter preserved from import */
  headerExtra?: GedNode[];
  /** Raw top-level GEDCOM records we don't model (SOUR, REPO, NOTE...) */
  otherRecords?: GedNode[];
  /** Coordinates of places, keyed by place text */
  places?: Record<string, PlaceGeo>;
}

export interface TreeData {
  meta: TreeMeta;
  persons: Map<string, Person>;
  families: Map<string, Family>;
  photos: Map<string, PhotoMeta>;
}
