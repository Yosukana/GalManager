export interface VndbImage {
  id?: string;
  url: string;
  dims?: [number, number];
  sexual?: number;
  violence?: number;
  votecount?: number;
  thumbnail?: string;
  thumbnail_dims?: [number, number];
}

export interface VndbTitle {
  lang: string;
  title: string;
  latin?: string | null;
  official?: boolean;
  main?: boolean;
}

export interface VndbDeveloper {
  id: string;
  name: string;
  original?: string | null;
  aliases?: string[];
  type?: string;
}

export interface VndbExternalLink {
  url: string;
  label: string;
  name?: string;
  id?: string | number;
}

export interface VndbVoiceActor {
  character: { id: string };
  staff: {
    id: string;
    name: string;
    original?: string | null;
  };
  note?: string | null;
}

export interface VndbVnSummary {
  id: string;
  title: string;
  alttitle: string | null;
  released: string | null;
  rating: number | null;
  votecount: number;
  image: VndbImage | null;
}

export interface VndbVn extends VndbVnSummary {
  titles: VndbTitle[];
  aliases: string[];
  olang: string;
  devstatus: number;
  languages: string[];
  platforms: string[];
  length: number | null;
  length_minutes: number | null;
  length_votes: number;
  average: number | null;
  developers: VndbDeveloper[];
  extlinks: VndbExternalLink[];
  va?: VndbVoiceActor[];
}

export interface VndbUserLabel {
  id: number;
  label: string;
  count?: number;
}

export interface VndbUserEntry {
  id: string;
  added: number;
  voted: number | null;
  lastmod: number;
  vote: number | null;
  started: string | null;
  finished: string | null;
  notes: string | null;
  labels: VndbUserLabel[];
}

export interface VndbCollectionPatch {
  vote?: number | null;
  started?: string | null;
  finished?: string | null;
  notes?: string | null;
  labels_set?: number[];
  labels_unset?: number[];
}

export interface VndbAuthInfo {
  id: string;
  username: string;
  permissions: string[];
}

export interface VndbCharacterVn {
  id: string;
  role: string;
  spoiler: number;
}

export interface VndbCharacter {
  id: string;
  name: string;
  original: string | null;
  aliases: string[];
  image: VndbImage | null;
  blood_type: string | null;
  height: number | null;
  weight: number | null;
  bust: number | null;
  waist: number | null;
  hips: number | null;
  cup: string | null;
  age: number | null;
  birthday: [number, number] | null;
  sex: [string | null, string | null] | null;
  gender: [string | null, string | null] | null;
  vns: VndbCharacterVn[];
}
