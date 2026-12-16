import { describe, expect, it } from "vitest";
import { mapVndbCharactersForVn } from "../../src/services/vndbCharacters";
import type { VndbCharacter, VndbVn } from "../../src/types/vndb";

function character(overrides: Partial<VndbCharacter> = {}): VndbCharacter {
  return {
    id: "c1",
    name: "Heroine",
    original: "ヒロイン",
    aliases: [],
    image: { url: "https://t.vndb.org/ch/1.jpg", dims: [200, 300] },
    blood_type: "A",
    height: 160,
    weight: 48,
    bust: 80,
    waist: 58,
    hips: 83,
    cup: "B",
    age: 17,
    birthday: [4, 1],
    sex: ["f", "f"],
    gender: ["f", "f"],
    vns: [{ id: "v9", role: "main", spoiler: 0 }],
    ...overrides,
  };
}

const VN = {
  id: "v9",
  va: [
    {
      character: { id: "c1" },
      staff: { id: "s1", name: "Voice One", original: "声優一" },
    },
    {
      character: { id: "c1" },
      staff: { id: "s2", name: "Voice Two", original: null },
    },
  ],
} as VndbVn;

describe("mapVndbCharactersForVn", () => {
  it("keeps main/primary appearances and picks the strongest role with the lowest spoiler", () => {
    const mapped = mapVndbCharactersForVn(
      "v9",
      [
        character({
          vns: [
            { id: "v9", role: "primary", spoiler: 1 },
            { id: "v9", role: "main", spoiler: 2 },
            { id: "v9", role: "main", spoiler: 1 },
            { id: "v8", role: "main", spoiler: 0 },
          ],
        }),
        character({
          id: "c2",
          vns: [{ id: "v9", role: "side", spoiler: 0 }],
        }),
        character({
          id: "c3",
          vns: [{ id: "v9", role: "primary", spoiler: 2 }],
        }),
      ],
      VN,
    );
    expect(mapped.map((item) => [item.profile.vndbId, item.role, item.spoiler])).toEqual([
      ["c1", "main", 1],
      ["c3", "primary", 2],
    ]);
    expect(mapped[0]?.profile).toMatchObject({
      name: "Heroine",
      originalName: "ヒロイン",
      imageUrl: "https://t.vndb.org/ch/1.jpg",
      sexApparent: "f",
      sexReal: "f",
      genderApparent: "f",
      genderReal: "f",
      bloodType: "A",
      birthdayMonth: 4,
      birthdayDay: 1,
      age: 17,
      heightCm: 160,
      weightKg: 48,
      bustCm: 80,
      waistCm: 58,
      hipsCm: 83,
      cupSize: "B",
    });
    expect(mapped[0]?.voiceActors).toEqual([
      { id: "s1", name: "Voice One", original: "声優一" },
      { id: "s2", name: "Voice Two", original: null },
    ]);
  });

  it("keeps separate entries with the same name and deduplicates aliases", () => {
    const mapped = mapVndbCharactersForVn("v9", [
      character({ id: "c1", aliases: ["Same", "Same", " "] }),
      character({ id: "c2", name: "Heroine", aliases: [] }),
    ]);
    expect(mapped).toHaveLength(2);
    expect(mapped[0]?.profile.aliases).toEqual(["Same"]);
  });

  it("skips characters that do not appear in the requested VN", () => {
    expect(
      mapVndbCharactersForVn("v9", [
        character({ vns: [{ id: "v8", role: "main", spoiler: 0 }] }),
      ]),
    ).toEqual([]);
  });
});
