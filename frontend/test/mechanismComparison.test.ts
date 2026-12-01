import { describe, expect, it } from "vitest";
import { UUID } from "crypto";
import {
  areExactValuesEqual,
  buildCompareUrl,
  compareMechanisms,
  ComparisonSource,
  formatExactValue,
  parseCompareUrlParams,
} from "../src/helpers/mechanismComparison";
import {
  Family,
  Mechanism,
  Phase,
  Reaction,
  Species,
} from "../src/types/chemistryModels";

const uuid = (n: number): UUID =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}` as UUID;

function makeSpecies(
  id: UUID,
  name: string,
  overrides: Partial<Species> = {},
): Species {
  return {
    id,
    name,
    description: "",
    ...overrides,
  };
}

function makeReaction(
  id: UUID,
  name: string,
  overrides: Partial<Reaction> = {},
): Reaction {
  return {
    id,
    name,
    description: "",
    type: "ARRHENIUS",
    reactants: [],
    products: [],
    attributes: {},
    ...overrides,
  };
}

function makePhase(
  id: UUID,
  name: string,
  overrides: Partial<Phase> = {},
): Phase {
  return {
    id,
    name,
    description: "",
    speciesIds: [],
    ...overrides,
  };
}

function makeFamily(
  id: UUID,
  name: string,
  partial: Partial<Family> = {},
): Family {
  return {
    id,
    name,
    description: "",
    isPublic: true,
    owner: null,
    species: [],
    reactions: [],
    phases: [],
    mechanisms: [],
    ...partial,
  };
}

describe("mechanismComparison", () => {
  it("handles exact equality and formatting for numbers, NaN, booleans, arrays, and objects", () => {
    expect(areExactValuesEqual(null, undefined)).toBe(true);
    expect(areExactValuesEqual("", undefined)).toBe(true);
    expect(areExactValuesEqual(0, undefined)).toBe(false);
    expect(areExactValuesEqual(false, undefined)).toBe(false);
    expect(areExactValuesEqual(NaN, NaN)).toBe(true);
    expect(areExactValuesEqual([1, 2], [1, 2])).toBe(true);
    expect(areExactValuesEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(areExactValuesEqual([1, 2], [1, 3])).toBe(false);
    expect(areExactValuesEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(areExactValuesEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(areExactValuesEqual(1, "1")).toBe(false);

    expect(formatExactValue(undefined)).toBe("—");
    expect(formatExactValue(true)).toBe("Yes");
    expect(formatExactValue(false)).toBe("No");
    expect(formatExactValue([])).toBe("[]");
    expect(formatExactValue([1, 2.5])).toBe("[1, 2.5]");
    expect(formatExactValue({ k: "v" })).toBe('{"k":"v"}');
  });

  it("computes species and reactions only-in-A, only-in-B, common, and per-reaction param diffs across families", () => {
    const spA_O3 = makeSpecies(uuid(1), "O3", {
      molecularWeight: 0.048,
      isThirdBody: false,
      otherProperties: { customKey: "v1" },
    });
    const spA_NO = makeSpecies(uuid(2), "NO", { molecularWeight: 0.03 });
    const spA_NO2 = makeSpecies(uuid(3), "NO2", { molecularWeight: 0.046 });
    const spA_OH = makeSpecies(uuid(4), "OH", { molecularWeight: 0.017 });

    const spB_O3 = makeSpecies(uuid(101), "o3", {
      molecularWeight: 0.048,
      isThirdBody: true,
      otherProperties: { customKey: "v2", extraKey: 42 },
    });
    const spB_NO = makeSpecies(uuid(102), "NO", { molecularWeight: 0.03001 });
    const spB_NO2 = makeSpecies(uuid(103), "NO2", { molecularWeight: 0.046 });
    const spB_HO2 = makeSpecies(uuid(104), "HO2", { molecularWeight: 0.033 });

    const rxnA1 = makeReaction(uuid(10), "R1", {
      type: "ARRHENIUS",
      reactants: [
        { speciesId: spA_O3.id, coefficient: 1 },
        { speciesId: spA_NO.id, coefficient: 1 },
      ],
      products: [{ speciesId: spA_NO2.id, coefficient: 1 }],
      attributes: {
        A: { value: 1.4e-12 },
        C: { value: -1310, units: "K" },
      },
    });
    const rxnA2 = makeReaction(uuid(11), "R_only_A", {
      type: "FIRST_ORDER_LOSS",
      reactants: [{ speciesId: spA_OH.id, coefficient: 1 }],
      attributes: { scalingFactor: { value: 1.0 } },
    });

    const rxnB1 = makeReaction(uuid(110), "R1", {
      type: "ARRHENIUS",
      reactants: [
        { speciesId: spB_O3.id, coefficient: 1 },
        { speciesId: spB_NO.id, coefficient: 1 },
      ],
      products: [{ speciesId: spB_NO2.id, coefficient: 1 }],
      attributes: {
        A: { value: 2.0e-12 },
        C: { value: -1400, units: "K" },
      },
    });
    const rxnB2 = makeReaction(uuid(111), "R_only_B", {
      type: "EMISSION",
      products: [{ speciesId: spB_HO2.id, coefficient: 1 }],
      attributes: { scalingFactor: { value: 2.5 } },
    });

    const mechA: Mechanism = {
      id: uuid(20),
      name: "Mech A",
      description: "",
      familyId: uuid(1000),
      speciesIds: [spA_O3.id, spA_NO.id, spA_NO2.id, spA_OH.id],
      reactionIds: [rxnA1.id, rxnA2.id],
      phaseIds: [],
    };
    const mechB: Mechanism = {
      id: uuid(120),
      name: "Mech B",
      description: "",
      familyId: uuid(2000),
      speciesIds: [spB_O3.id, spB_NO.id, spB_NO2.id, spB_HO2.id],
      reactionIds: [rxnB1.id, rxnB2.id],
      phaseIds: [],
    };

    const famA = makeFamily(uuid(1000), "Family A", {
      species: [spA_O3, spA_NO, spA_NO2, spA_OH],
      reactions: [rxnA1, rxnA2],
      mechanisms: [mechA],
    });
    const famB = makeFamily(uuid(2000), "Family B", {
      species: [spB_O3, spB_NO, spB_NO2, spB_HO2],
      reactions: [rxnB1, rxnB2],
      mechanisms: [mechB],
    });

    const result = compareMechanisms(
      { label: "Family A / Mech A", family: famA, mechanism: mechA },
      { label: "Family B / Mech B", family: famB, mechanism: mechB },
    );

    // Species summary (O3 matched case-insensitively with o3)
    expect(result.summary.species).toEqual({
      onlyInA: 1, // OH
      onlyInB: 1, // HO2
      common: 3, // O3/o3, NO, NO2
      modified: 2, // O3/o3 + NO
      identical: 1, // NO2
      sourceDeleted: 0,
    });

    const o3Diff = result.species.find(
      (s) => s.status === "common" && s.speciesA.name === "O3",
    );
    expect(o3Diff?.status).toBe("common");
    if (o3Diff?.status === "common") {
      expect(o3Diff.diffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "isThirdBody",
            valueA: "No",
            valueB: "Yes",
          }),
          expect.objectContaining({
            key: "otherProperties.customKey",
            valueA: "v1",
            valueB: "v2",
          }),
          expect.objectContaining({
            key: "otherProperties.extraKey",
            valueA: "—",
            valueB: "42",
          }),
        ]),
      );
    }

    // Reactions summary
    expect(result.summary.reactions).toEqual({
      onlyInA: 1,
      onlyInB: 1,
      common: 1,
      modified: 1,
      identical: 0,
      sourceDeleted: 0,
    });

    const r1Diff = result.reactions.find((r) => r.status === "common");
    expect(r1Diff?.status).toBe("common");
    if (r1Diff?.status === "common") {
      expect(r1Diff.paramDiffs).toHaveLength(2);
      expect(r1Diff.paramDiffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "attr.A",
            valueA: "1.4e-12",
            valueB: "2e-12",
            isParameter: true,
          }),
          expect.objectContaining({
            key: "attr.C",
            valueA: "-1310",
            valueB: "-1400",
            isParameter: true,
          }),
        ]),
      );
    }
  });

  it("matches unnamed reactions by equation, and diffs reaction type, description, gas phase, branched equations, and surface gasPhaseSpeciesId", () => {
    const spA1 = makeSpecies(uuid(1), "O3");
    const spA2 = makeSpecies(uuid(2), "NO");
    const spA3 = makeSpecies(uuid(3), "NO2");
    const spA4 = makeSpecies(uuid(4), "RONO2");

    const spB1 = makeSpecies(uuid(101), "O3");
    const spB2 = makeSpecies(uuid(102), "NO");
    const spB3 = makeSpecies(uuid(103), "NO2");
    const spB4 = makeSpecies(uuid(104), "RONO2");

    const phaseA = makePhase(uuid(30), "gas_a");
    const phaseB = makePhase(uuid(130), "gas_b");

    // Unnamed reaction with reactants in reverse order + different reaction type
    const rxnA1 = makeReaction(uuid(10), "", {
      type: "ARRHENIUS",
      reactants: [
        { speciesId: spA1.id, coefficient: 1 },
        { speciesId: spA2.id, coefficient: 1 },
      ],
      products: [{ speciesId: spA3.id, coefficient: 1 }],
      attributes: { A: { value: 1e-12 } },
    });
    const rxnB1 = makeReaction(uuid(110), "", {
      type: "TROE",
      reactants: [
        { speciesId: spB2.id, coefficient: 1 },
        { speciesId: spB1.id, coefficient: 1 },
      ],
      products: [{ speciesId: spB3.id, coefficient: 1 }],
      attributes: { k0A: { value: 3e-12 } },
    });

    // Named branched reaction with equation, description, and gasPhaseId diffs
    const rxnA2 = makeReaction(uuid(11), "BranchedRxn", {
      type: "BRANCHED_NO_RO2",
      description: "Old desc",
      gasPhaseId: phaseA.id,
      reactants: [{ speciesId: spA2.id, coefficient: 2 }],
      products: [
        { speciesId: spA3.id, coefficient: 1, branch: "alkoxy" },
        { speciesId: spA4.id, coefficient: 1, branch: "nitrate" },
      ],
    });
    const rxnB2 = makeReaction(uuid(111), "BranchedRxn", {
      type: "BRANCHED_NO_RO2",
      description: "New desc",
      gasPhaseId: phaseB.id,
      reactants: [{ speciesId: spB2.id, coefficient: 1 }],
      products: [
        { speciesId: spB3.id, coefficient: 2, branch: "alkoxy" },
        { speciesId: spB4.id, coefficient: 1, branch: "nitrate" },
      ],
    });

    // Surface reaction using gasPhaseSpeciesId
    const rxnA3 = makeReaction(uuid(12), "SurfRxn", {
      type: "SURFACE",
      gasPhaseSpeciesId: spA1.id,
      products: [{ speciesId: spA3.id, coefficient: 1, branch: "gas-phase" }],
      attributes: { reactionProbability: { value: 0.1 } },
    });
    const rxnB3 = makeReaction(uuid(112), "SurfRxn", {
      type: "SURFACE",
      gasPhaseSpeciesId: spB2.id,
      products: [{ speciesId: spB3.id, coefficient: 1, branch: "gas-phase" }],
      attributes: { reactionProbability: { value: 0.2 } },
    });

    const famA = makeFamily(uuid(1000), "A", {
      species: [spA1, spA2, spA3, spA4],
      reactions: [rxnA1, rxnA2, rxnA3],
      phases: [phaseA],
    });
    const famB = makeFamily(uuid(2000), "B", {
      species: [spB1, spB2, spB3, spB4],
      reactions: [rxnB1, rxnB2, rxnB3],
      phases: [phaseB],
    });

    const result = compareMechanisms(
      { label: "A", family: famA },
      { label: "B", family: famB },
    );

    expect(result.summary.reactions.common).toBe(3);

    const eqMatched = result.reactions.find(
      (r) => r.status === "common" && r.reactionA.id === rxnA1.id,
    );
    expect(eqMatched?.status).toBe("common");
    if (eqMatched?.status === "common") {
      expect(eqMatched.matchMethod).toBe("equation");
      expect(eqMatched.otherDiffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "type",
            valueA: "Arrhenius",
            valueB: "Troe (Fall-Off)",
          }),
        ]),
      );
    }

    const branched = result.reactions.find(
      (r) => r.status === "common" && r.reactionA.name === "BranchedRxn",
    );
    expect(branched?.status).toBe("common");
    if (branched?.status === "common") {
      expect(branched.otherDiffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: "equation" }),
          expect.objectContaining({
            key: "description",
            valueA: "Old desc",
            valueB: "New desc",
          }),
          expect.objectContaining({
            key: "gasPhase",
            valueA: "gas_a",
            valueB: "gas_b",
          }),
        ]),
      );
    }

    const surf = result.reactions.find(
      (r) => r.status === "common" && r.reactionA.name === "SurfRxn",
    );
    expect(surf?.status).toBe("common");
    if (surf?.status === "common") {
      expect(surf.otherDiffs).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: "equation" })]),
      );
      expect(surf.paramDiffs).toEqual([
        expect.objectContaining({
          key: "attr.reactionProbability",
          valueA: "0.1",
          valueB: "0.2",
        }),
      ]);
    }
  });

  it("matches by direct ID, reverse sourceObjectId, and shared sourceObjectId across two frozen versions", () => {
    const sharedSourceId = uuid(1);
    const liveSp = makeSpecies(sharedSourceId, "O3");
    const frozenV1 = makeSpecies(uuid(501), "O3_v1", {
      sourceObjectId: sharedSourceId,
    });
    const frozenV2 = makeSpecies(uuid(601), "O3_v2", {
      sourceObjectId: sharedSourceId,
    });

    // 1. Direct ID match (same family, two mechanisms)
    const fam = makeFamily(uuid(1000), "Fam", { species: [liveSp] });
    const directRes = compareMechanisms(
      { label: "M1", family: fam },
      { label: "M2", family: fam },
    );
    expect(directRes.species[0].status).toBe("common");
    if (directRes.species[0].status === "common") {
      expect(directRes.species[0].matchMethod).toBe("id");
    }

    // 2. Live (A) vs Frozen (B): b.sourceObjectId === a.id
    const reverseRes = compareMechanisms(
      { label: "Live", family: fam, isFrozenVersion: false },
      {
        label: "Frozen",
        family: makeFamily(uuid(1000), "Fam", { species: [frozenV1] }),
        isFrozenVersion: true,
      },
    );
    expect(reverseRes.species[0].status).toBe("common");
    if (reverseRes.species[0].status === "common") {
      expect(reverseRes.species[0].matchMethod).toBe("sourceLink");
    }

    // 3. Frozen v1 (A) vs Frozen v2 (B): shared sourceObjectId
    const sharedRes = compareMechanisms(
      {
        label: "V1",
        family: makeFamily(uuid(1000), "Fam", { species: [frozenV1] }),
        isFrozenVersion: true,
      },
      {
        label: "V2",
        family: makeFamily(uuid(1000), "Fam", { species: [frozenV2] }),
        isFrozenVersion: true,
      },
    );
    expect(sharedRes.species[0].status).toBe("common");
    if (sharedRes.species[0].status === "common") {
      expect(sharedRes.species[0].matchMethod).toBe("sourceLink");
      expect(sharedRes.species[0].diffs).toEqual([
        expect.objectContaining({
          key: "name",
          valueA: "O3_v1",
          valueB: "O3_v2",
        }),
      ]);
    }
  });

  it("matches frozen verified version objects by sourceObjectId before name, shows exact diffs, and marks deleted source objects", () => {
    const liveSpId1 = uuid(1);
    const liveSpIdDeleted = uuid(2);
    const liveSpIdRemovedFromMech = uuid(3);
    const liveRxnId1 = uuid(10);
    const liveRxnIdDeleted = uuid(11);

    const frozenSp1 = makeSpecies(uuid(501), "O3", {
      sourceObjectId: liveSpId1,
      molecularWeight: 0.048,
    });
    const frozenSpDeleted = makeSpecies(uuid(502), "OLD_SPECIES", {
      sourceObjectId: liveSpIdDeleted,
    });
    const frozenSpRemovedFromMech = makeSpecies(uuid(503), "KEPT_IN_FAMILY", {
      sourceObjectId: liveSpIdRemovedFromMech,
    });
    const frozenRxn1 = makeReaction(uuid(510), "OldName", {
      sourceObjectId: liveRxnId1,
      reactants: [{ speciesId: frozenSp1.id, coefficient: 1 }],
      attributes: { A: { value: 100 } },
    });
    const frozenRxnDeleted = makeReaction(uuid(511), "DeletedRxn", {
      sourceObjectId: liveRxnIdDeleted,
      reactants: [{ speciesId: frozenSpDeleted.id, coefficient: 1 }],
    });

    const frozenMech: Mechanism = {
      id: uuid(520),
      sourceObjectId: uuid(20),
      name: "Mech v1",
      description: "",
      familyId: uuid(1000),
      speciesIds: [
        frozenSp1.id,
        frozenSpDeleted.id,
        frozenSpRemovedFromMech.id,
      ],
      reactionIds: [frozenRxn1.id, frozenRxnDeleted.id],
      phaseIds: [],
    };

    const liveSp1 = makeSpecies(liveSpId1, "Ozone", {
      molecularWeight: 0.04801,
    });
    const liveSpRemovedFromMech = makeSpecies(
      liveSpIdRemovedFromMech,
      "KEPT_IN_FAMILY",
    );
    const liveRxn1 = makeReaction(liveRxnId1, "NewName", {
      reactants: [{ speciesId: liveSp1.id, coefficient: 1 }],
      attributes: { A: { value: 250 } },
    });

    const liveMech: Mechanism = {
      id: uuid(20),
      name: "Mech",
      description: "",
      familyId: uuid(1000),
      speciesIds: [liveSp1.id],
      reactionIds: [liveRxn1.id],
      phaseIds: [],
    };

    const frozenFamily = makeFamily(uuid(1000), "Fam", {
      species: [frozenSp1, frozenSpDeleted, frozenSpRemovedFromMech],
      reactions: [frozenRxn1, frozenRxnDeleted],
      mechanisms: [frozenMech],
    });
    const liveFamily = makeFamily(uuid(1000), "Fam", {
      species: [liveSp1, liveSpRemovedFromMech],
      reactions: [liveRxn1],
      mechanisms: [liveMech],
    });

    const sourceA: ComparisonSource = {
      label: "Verified v1",
      family: frozenFamily,
      mechanism: frozenMech,
      isFrozenVersion: true,
    };
    const sourceB: ComparisonSource = {
      label: "Current",
      family: liveFamily,
      mechanism: liveMech,
      isFrozenVersion: false,
    };

    const result = compareMechanisms(sourceA, sourceB);

    const sp1Match = result.species.find(
      (s) => s.status === "common" && s.speciesA.id === frozenSp1.id,
    );
    expect(sp1Match?.status).toBe("common");
    if (sp1Match?.status === "common") {
      expect(sp1Match.matchMethod).toBe("sourceLink");
      expect(sp1Match.speciesB.name).toBe("Ozone");
      expect(sp1Match.diffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "name",
            valueA: "O3",
            valueB: "Ozone",
          }),
          expect.objectContaining({
            key: "molecularWeight",
            valueA: "0.048",
            valueB: "0.04801",
          }),
        ]),
      );
    }

    const spDeleted = result.species.find(
      (s) => s.status === "only-in-a" && s.speciesA.id === frozenSpDeleted.id,
    );
    expect(spDeleted?.status).toBe("only-in-a");
    if (spDeleted?.status === "only-in-a") {
      expect(spDeleted.missingReason).toBe("source-deleted");
    }

    const spRemoved = result.species.find(
      (s) =>
        s.status === "only-in-a" &&
        s.speciesA.id === frozenSpRemovedFromMech.id,
    );
    expect(spRemoved?.status).toBe("only-in-a");
    if (spRemoved?.status === "only-in-a") {
      expect(spRemoved.missingReason).toBe("removed-from-mechanism");
    }

    const rxn1Match = result.reactions.find(
      (r) => r.status === "common" && r.reactionA.id === frozenRxn1.id,
    );
    expect(rxn1Match?.status).toBe("common");
    if (rxn1Match?.status === "common") {
      expect(rxn1Match.matchMethod).toBe("sourceLink");
      expect(rxn1Match.paramDiffs).toEqual([
        expect.objectContaining({
          key: "attr.A",
          valueA: "100",
          valueB: "250",
        }),
      ]);
      expect(rxn1Match.otherDiffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "name",
            valueA: "OldName",
            valueB: "NewName",
          }),
        ]),
      );
    }

    const rxnDeleted = result.reactions.find(
      (r) => r.status === "only-in-a" && r.reactionA.id === frozenRxnDeleted.id,
    );
    expect(rxnDeleted?.status).toBe("only-in-a");
    if (rxnDeleted?.status === "only-in-a") {
      expect(rxnDeleted.missingReason).toBe("source-deleted");
    }

    expect(result.summary.species.sourceDeleted).toBe(1);
    expect(result.summary.reactions.sourceDeleted).toBe(1);
  });

  it("diffs phase name, description, member species, diffusion coefficients, densities, and unmatched phases", () => {
    const spA1 = makeSpecies(uuid(1), "O3");
    const spA2 = makeSpecies(uuid(2), "NO");
    const spB1 = makeSpecies(uuid(101), "O3");
    const spB2 = makeSpecies(uuid(102), "HO2");

    const phaseA = makePhase(uuid(30), "gas", {
      sourceObjectId: uuid(130),
      description: "Old phase desc",
      speciesIds: [spA1.id, spA2.id],
      diffusionCoefficients: { [spA1.id]: 1.5e-5 },
      densities: { [spA1.id]: 1.2 },
    });
    const phaseAOnly = makePhase(uuid(31), "aerosol_old", {
      sourceObjectId: uuid(9999),
    });

    const phaseB = makePhase(uuid(130), "gas_renamed", {
      description: "New phase desc",
      speciesIds: [spB1.id, spB2.id],
      diffusionCoefficients: { [spB1.id]: 2.0e-5 },
      densities: { [spB1.id]: 1.5 },
    });
    const phaseBOnly = makePhase(uuid(131), "aqueous");

    const result = compareMechanisms(
      {
        label: "A",
        isFrozenVersion: true,
        family: makeFamily(uuid(1000), "A", {
          species: [spA1, spA2],
          phases: [phaseA, phaseAOnly],
        }),
      },
      {
        label: "B",
        isFrozenVersion: false,
        family: makeFamily(uuid(2000), "B", {
          species: [spB1, spB2],
          phases: [phaseB, phaseBOnly],
        }),
      },
    );

    expect(result.summary.phases).toEqual({
      onlyInA: 1,
      onlyInB: 1,
      common: 1,
      modified: 1,
      identical: 0,
      sourceDeleted: 1,
    });

    const commonPhase = result.phases.find((p) => p.status === "common");
    expect(commonPhase?.status).toBe("common");
    if (commonPhase?.status === "common") {
      expect(commonPhase.diffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "name",
            valueA: "gas",
            valueB: "gas_renamed",
          }),
          expect.objectContaining({
            key: "description",
            valueA: "Old phase desc",
            valueB: "New phase desc",
          }),
          expect.objectContaining({
            key: "species",
            valueA: "Only in A: NO",
            valueB: "Only in B: HO2",
          }),
          expect.objectContaining({
            key: "diffusion.O3",
            valueA: "0.000015",
            valueB: "0.00002",
          }),
          expect.objectContaining({
            key: "density.O3",
            valueA: "1.2",
            valueB: "1.5",
          }),
        ]),
      );
    }

    const deletedPhase = result.phases.find((p) => p.status === "only-in-a");
    expect(deletedPhase?.status).toBe("only-in-a");
    if (deletedPhase?.status === "only-in-a") {
      expect(deletedPhase.missingReason).toBe("source-deleted");
    }
  });

  it("builds and parses shareable /editor compare URLs round-trip", () => {
    const params = {
      a: {
        familyId: uuid(1000),
        mechanismId: uuid(20),
        versionId: uuid(500),
      },
      b: {
        familyId: uuid(2000),
        mechanismId: uuid(120),
      },
    };
    const url = buildCompareUrl(params);
    expect(url).toContain("/editor?");
    expect(url).toContain(`id=${uuid(1000)}`);
    expect(url).toContain("tab=compare");
    expect(url).toContain(`versionA=${uuid(500)}`);
    expect(url).toContain(`familyB=${uuid(2000)}`);

    const parsed = parseCompareUrlParams(url.slice("/editor".length));
    expect(parsed).toEqual({
      a: {
        familyId: uuid(1000),
        mechanismId: uuid(20),
        versionId: uuid(500),
      },
      b: {
        familyId: uuid(2000),
        mechanismId: uuid(120),
        versionId: undefined,
      },
    });
  });
});
