import {
  Family,
  Mechanism,
  Phase,
  Reaction,
  reactionAttributeOptions,
  Species,
  VerifiedMechanismVersion,
} from "../types/chemistryModels";
import { reactionToString, reactionTypeToString } from "./stringify";

export type ComparisonSource = {
  label: string;
  family: Family;
  mechanism?: Mechanism | null;
  isFrozenVersion?: boolean;
  verifiedVersion?: VerifiedMechanismVersion | null;
};

export type MatchMethod = "id" | "sourceLink" | "name" | "equation";

export type FieldDiff = {
  key: string;
  label: string;
  valueA: string;
  valueB: string;
  units?: string;
  isParameter?: boolean;
};

export type MissingSourceReason =
  | "source-deleted"
  | "removed-from-mechanism"
  | undefined;

export type SpeciesComparisonItem =
  | {
      status: "only-in-a";
      speciesA: Species;
      missingReason?: MissingSourceReason;
    }
  | {
      status: "only-in-b";
      speciesB: Species;
      missingReason?: MissingSourceReason;
    }
  | {
      status: "common";
      speciesA: Species;
      speciesB: Species;
      matchMethod: MatchMethod;
      diffs: FieldDiff[];
    };

export type ReactionComparisonItem =
  | {
      status: "only-in-a";
      reactionA: Reaction;
      missingReason?: MissingSourceReason;
    }
  | {
      status: "only-in-b";
      reactionB: Reaction;
      missingReason?: MissingSourceReason;
    }
  | {
      status: "common";
      reactionA: Reaction;
      reactionB: Reaction;
      matchMethod: MatchMethod;
      diffs: FieldDiff[];
      paramDiffs: FieldDiff[];
      otherDiffs: FieldDiff[];
    };

export type PhaseComparisonItem =
  | {
      status: "only-in-a";
      phaseA: Phase;
      missingReason?: MissingSourceReason;
    }
  | {
      status: "only-in-b";
      phaseB: Phase;
      missingReason?: MissingSourceReason;
    }
  | {
      status: "common";
      phaseA: Phase;
      phaseB: Phase;
      matchMethod: MatchMethod;
      diffs: FieldDiff[];
    };

export type CategorySummary = {
  onlyInA: number;
  onlyInB: number;
  common: number;
  modified: number;
  identical: number;
  sourceDeleted: number;
};

export type ComparisonSummary = {
  species: CategorySummary;
  reactions: CategorySummary;
  phases: CategorySummary;
};

export type MechanismComparisonResult = {
  species: SpeciesComparisonItem[];
  reactions: ReactionComparisonItem[];
  phases: PhaseComparisonItem[];
  summary: ComparisonSummary;
};

export type CompareSideParams = {
  familyId?: string;
  mechanismId?: string;
  versionId?: string;
};

export type CompareUrlParams = {
  a: CompareSideParams;
  b: CompareSideParams;
};

/**
 * Builds a shareable `/editor?id=...&tab=compare&...` URL from side A and side B selection params.
 */
export function buildCompareUrl(params: CompareUrlParams): string {
  const search = new URLSearchParams();
  if (params.a.familyId) search.set("id", params.a.familyId);
  search.set("tab", "compare");
  if (params.a.mechanismId) search.set("mechanismA", params.a.mechanismId);
  if (params.a.versionId) search.set("versionA", params.a.versionId);
  if (params.b.familyId) search.set("familyB", params.b.familyId);
  if (params.b.mechanismId) search.set("mechanismB", params.b.mechanismId);
  if (params.b.versionId) search.set("versionB", params.b.versionId);
  return `/editor?${search.toString()}`;
}

/**
 * Parses compare query string parameters into structured side A / side B selections.
 */
export function parseCompareUrlParams(search: string): CompareUrlParams {
  const params = new URLSearchParams(search);
  return {
    a: {
      familyId: params.get("familyA") || params.get("id") || undefined,
      mechanismId: params.get("mechanismA") || undefined,
      versionId: params.get("versionA") || undefined,
    },
    b: {
      familyId: params.get("familyB") || undefined,
      mechanismId: params.get("mechanismB") || undefined,
      versionId: params.get("versionB") || undefined,
    },
  };
}

/**
 * Extracts items in a mechanism (or all items in the family when mechanism is null/undefined).
 */
export function getItemsForSource<T extends { id: string }>(
  allItems: T[],
  ids?: string[] | null,
): T[] {
  if (!ids) {
    return allItems;
  }
  const byId = new Map<string, T>(allItems.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const result: T[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const item = byId.get(id);
    if (item) result.push(item);
  }
  return result;
}

/**
 * Deep equality for exact value comparison.
 * Treats null, undefined, and empty string as equivalent empty values,
 * while preserving numeric 0 and boolean false as distinct from empty.
 */
export function areExactValuesEqual(a: unknown, b: unknown): boolean {
  const isEmpty = (v: unknown) => v === null || v === undefined || v === "";
  if (isEmpty(a) && isEmpty(b)) return true;
  if (isEmpty(a) || isEmpty(b)) return false;

  if (typeof a === "number" && typeof b === "number") {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    return a === b;
  }

  if (a === b) return true;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => areExactValuesEqual(item, b[idx]));
  }

  if (
    typeof a === "object" &&
    typeof b === "object" &&
    a !== null &&
    b !== null &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(objA), ...Object.keys(objB)]);
    for (const key of keys) {
      if (!areExactValuesEqual(objA[key], objB[key])) return false;
    }
    return true;
  }

  return false;
}

/**
 * Formats an exact value for diff display without rounding or losing precision.
 */
export function formatExactValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "number") return String(val);
  if (typeof val === "string") return val;
  if (Array.isArray(val)) {
    if (val.length === 0) return "[]";
    return `[${val.map((item) => formatExactValue(item)).join(", ")}]`;
  }
  if (typeof val === "object") {
    return JSON.stringify(val);
  }
  return String(val);
}

/**
 * Computes key-by-key diffs for optional `otherProperties` maps.
 */
function diffOtherProperties(
  propsA?: Record<string, unknown>,
  propsB?: Record<string, unknown>,
): FieldDiff[] {
  const keys = Array.from(
    new Set([...Object.keys(propsA || {}), ...Object.keys(propsB || {})]),
  ).sort();
  const diffs: FieldDiff[] = [];
  for (const key of keys) {
    const valA = propsA?.[key];
    const valB = propsB?.[key];
    if (!areExactValuesEqual(valA, valB)) {
      diffs.push({
        key: `otherProperties.${key}`,
        label: `Property: ${key}`,
        valueA: formatExactValue(valA),
        valueB: formatExactValue(valB),
      });
    }
  }
  return diffs;
}

/**
 * Computes exact field-level diffs between two Species objects.
 */
export function diffSpecies(a: Species, b: Species): FieldDiff[] {
  const diffs: FieldDiff[] = [];

  const fields: Array<{
    key: keyof Species;
    label: string;
    units?: string;
  }> = [
    { key: "name", label: "Name" },
    { key: "description", label: "Description" },
    { key: "molecularWeight", label: "Molecular Weight", units: "kg mol⁻¹" },
    { key: "absoluteTolerance", label: "Absolute Tolerance" },
    {
      key: "constantConcentration",
      label: "Constant Concentration",
      units: "mol m⁻³",
    },
    {
      key: "constantMixingRatio",
      label: "Constant Mixing Ratio",
      units: "mol mol⁻¹",
    },
    { key: "isThirdBody", label: "Third Body" },
  ];

  for (const field of fields) {
    const valA = a[field.key];
    const valB = b[field.key];
    if (!areExactValuesEqual(valA, valB)) {
      diffs.push({
        key: field.key,
        label: field.label,
        valueA: formatExactValue(valA),
        valueB: formatExactValue(valB),
        units: field.units,
      });
    }
  }

  diffs.push(...diffOtherProperties(a.otherProperties, b.otherProperties));
  return diffs;
}

/**
 * Produces a canonical equation signature for a reaction based on resolved species names,
 * sorted reactants/products, coefficients, branches, and gas-phase species.
 */
export function canonicalReactionEquationKey(
  reaction: Reaction,
  speciesList: Species[],
): string {
  const nameById = new Map<string, string>(
    speciesList.map((s) => [s.id, s.name.trim().toLowerCase()]),
  );

  const reactants =
    reaction.reactants.length > 0
      ? reaction.reactants
      : reaction.gasPhaseSpeciesId
        ? [{ speciesId: reaction.gasPhaseSpeciesId, coefficient: 1 }]
        : [];

  const reactantParts = reactants
    .map((r) => {
      const name = nameById.get(r.speciesId) ?? r.speciesId;
      return `${r.coefficient}*${name}`;
    })
    .sort();

  const productParts = reaction.products
    .map((p) => {
      const name = nameById.get(p.speciesId) ?? p.speciesId;
      const branch = p.branch ? `${p.branch.trim().toLowerCase()}:` : "";
      return `${branch}${p.coefficient}*${name}`;
    })
    .sort();

  return `${reactantParts.join("+")}->${productParts.join("+")}`;
}

/**
 * Formats a human-readable reaction equation including branches if present.
 */
function formatReactionEquation(
  reaction: Reaction,
  speciesList: Species[],
): string {
  const hasBranches = reaction.products.some((p) => Boolean(p.branch));
  if (!hasBranches) {
    return reactionToString(reaction, speciesList);
  }
  const nameById = new Map<string, string>(
    speciesList.map((s) => [s.id, s.name]),
  );
  const reactants =
    reaction.reactants.length > 0
      ? reaction.reactants
      : reaction.gasPhaseSpeciesId
        ? [{ speciesId: reaction.gasPhaseSpeciesId, coefficient: 1 }]
        : [];
  const reactantStr =
    reactants
      .map((r) => {
        const name = nameById.get(r.speciesId) ?? "<unknown>";
        return `${r.coefficient !== 1 ? `${r.coefficient} ` : ""}${name}`;
      })
      .join(" + ") || "<none>";

  const branches = new Map<string, string[]>();
  for (const p of reaction.products) {
    const branchKey = p.branch || "default";
    const name = nameById.get(p.speciesId) ?? "<unknown>";
    const term = `${p.coefficient !== 1 ? `${p.coefficient} ` : ""}${name}`;
    const list = branches.get(branchKey) || [];
    list.push(term);
    branches.set(branchKey, list);
  }
  const productStr = Array.from(branches.entries())
    .map(([branch, terms]) => `${terms.join(" + ")} (${branch})`)
    .join(" | ");
  return `${reactantStr} -> ${productStr || "<none>"}`;
}

/**
 * Computes exact field-level and parameter-level diffs between two Reaction objects.
 */
export function diffReaction(
  a: Reaction,
  b: Reaction,
  speciesA: Species[],
  speciesB: Species[],
  phasesA: Phase[],
  phasesB: Phase[],
): { diffs: FieldDiff[]; paramDiffs: FieldDiff[]; otherDiffs: FieldDiff[] } {
  const otherDiffs: FieldDiff[] = [];
  const paramDiffs: FieldDiff[] = [];

  if (!areExactValuesEqual(a.name, b.name)) {
    otherDiffs.push({
      key: "name",
      label: "Name",
      valueA: formatExactValue(a.name),
      valueB: formatExactValue(b.name),
    });
  }

  if (!areExactValuesEqual(a.type, b.type)) {
    otherDiffs.push({
      key: "type",
      label: "Reaction Type",
      valueA: reactionTypeToString(a.type),
      valueB: reactionTypeToString(b.type),
    });
  }

  const eqKeyA = canonicalReactionEquationKey(a, speciesA);
  const eqKeyB = canonicalReactionEquationKey(b, speciesB);
  if (eqKeyA !== eqKeyB) {
    otherDiffs.push({
      key: "equation",
      label: "Equation",
      valueA: formatReactionEquation(a, speciesA),
      valueB: formatReactionEquation(b, speciesB),
    });
  }

  if (!areExactValuesEqual(a.description, b.description)) {
    otherDiffs.push({
      key: "description",
      label: "Description",
      valueA: formatExactValue(a.description),
      valueB: formatExactValue(b.description),
    });
  }

  const phaseNameA = a.gasPhaseId
    ? phasesA.find((p) => p.id === a.gasPhaseId)?.name || a.gasPhaseId
    : undefined;
  const phaseNameB = b.gasPhaseId
    ? phasesB.find((p) => p.id === b.gasPhaseId)?.name || b.gasPhaseId
    : undefined;
  if (!areExactValuesEqual(phaseNameA, phaseNameB)) {
    otherDiffs.push({
      key: "gasPhase",
      label: "Gas Phase",
      valueA: formatExactValue(phaseNameA),
      valueB: formatExactValue(phaseNameB),
    });
  }

  // Per-reaction parameter diffs (attributes)
  const attrKeys = Array.from(
    new Set([
      ...Object.keys(a.attributes || {}),
      ...Object.keys(b.attributes || {}),
    ]),
  ).sort();

  const typeOptionsA = reactionAttributeOptions[a.type] || {};
  const typeOptionsB = reactionAttributeOptions[b.type] || {};

  for (const key of attrKeys) {
    const attrA = a.attributes?.[key];
    const attrB = b.attributes?.[key];
    const valA = attrA?.value;
    const valB = attrB?.value;

    if (!areExactValuesEqual(valA, valB)) {
      const meta = typeOptionsA[key] || typeOptionsB[key];
      const label = attrA?.name || attrB?.name || meta?.name || key;
      const units = attrA?.units || attrB?.units || meta?.units;
      paramDiffs.push({
        key: `attr.${key}`,
        label,
        valueA: formatExactValue(valA),
        valueB: formatExactValue(valB),
        units,
        isParameter: true,
      });
    }
  }

  otherDiffs.push(...diffOtherProperties(a.otherProperties, b.otherProperties));

  return {
    diffs: [...paramDiffs, ...otherDiffs],
    paramDiffs,
    otherDiffs,
  };
}

/**
 * Computes exact field-level diffs between two Phase objects.
 */
export function diffPhase(
  a: Phase,
  b: Phase,
  speciesA: Species[],
  speciesB: Species[],
): FieldDiff[] {
  const diffs: FieldDiff[] = [];

  if (!areExactValuesEqual(a.name, b.name)) {
    diffs.push({
      key: "name",
      label: "Name",
      valueA: formatExactValue(a.name),
      valueB: formatExactValue(b.name),
    });
  }

  if (!areExactValuesEqual(a.description, b.description)) {
    diffs.push({
      key: "description",
      label: "Description",
      valueA: formatExactValue(a.description),
      valueB: formatExactValue(b.description),
    });
  }

  const speciesNameByIdA = new Map(speciesA.map((s) => [s.id, s.name]));
  const speciesNameByIdB = new Map(speciesB.map((s) => [s.id, s.name]));

  const namesA = Array.from(
    new Set((a.speciesIds || []).map((id) => speciesNameByIdA.get(id) ?? id)),
  ).sort();
  const namesB = Array.from(
    new Set((b.speciesIds || []).map((id) => speciesNameByIdB.get(id) ?? id)),
  ).sort();

  if (!areExactValuesEqual(namesA, namesB)) {
    const setA = new Set(namesA);
    const setB = new Set(namesB);
    const onlyA = namesA.filter((n) => !setB.has(n));
    const onlyB = namesB.filter((n) => !setA.has(n));
    diffs.push({
      key: "species",
      label: "Phase Species",
      valueA:
        onlyA.length > 0
          ? `Only in A: ${onlyA.join(", ")}`
          : `${namesA.length} species`,
      valueB:
        onlyB.length > 0
          ? `Only in B: ${onlyB.join(", ")}`
          : `${namesB.length} species`,
    });
  }

  // Diffusion coefficients mapped by species name
  const diffByNameA = new Map<string, number>();
  for (const [id, val] of Object.entries(a.diffusionCoefficients || {})) {
    const name =
      speciesNameByIdA.get(
        id as `${string}-${string}-${string}-${string}-${string}`,
      ) ?? id;
    diffByNameA.set(name, val);
  }
  const diffByNameB = new Map<string, number>();
  for (const [id, val] of Object.entries(b.diffusionCoefficients || {})) {
    const name =
      speciesNameByIdB.get(
        id as `${string}-${string}-${string}-${string}-${string}`,
      ) ?? id;
    diffByNameB.set(name, val);
  }
  const allDiffSpecies = Array.from(
    new Set([...diffByNameA.keys(), ...diffByNameB.keys()]),
  ).sort();
  for (const spName of allDiffSpecies) {
    const vA = diffByNameA.get(spName);
    const vB = diffByNameB.get(spName);
    if (!areExactValuesEqual(vA, vB)) {
      diffs.push({
        key: `diffusion.${spName}`,
        label: `Diffusion Coefficient (${spName})`,
        valueA: formatExactValue(vA),
        valueB: formatExactValue(vB),
        units: "m² s⁻¹",
      });
    }
  }

  // Densities mapped by species name
  const densityByNameA = new Map<string, number>();
  for (const [id, val] of Object.entries(a.densities || {})) {
    const name =
      speciesNameByIdA.get(
        id as `${string}-${string}-${string}-${string}-${string}`,
      ) ?? id;
    densityByNameA.set(name, val);
  }
  const densityByNameB = new Map<string, number>();
  for (const [id, val] of Object.entries(b.densities || {})) {
    const name =
      speciesNameByIdB.get(
        id as `${string}-${string}-${string}-${string}-${string}`,
      ) ?? id;
    densityByNameB.set(name, val);
  }
  const allDensitySpecies = Array.from(
    new Set([...densityByNameA.keys(), ...densityByNameB.keys()]),
  ).sort();
  for (const spName of allDensitySpecies) {
    const vA = densityByNameA.get(spName);
    const vB = densityByNameB.get(spName);
    if (!areExactValuesEqual(vA, vB)) {
      diffs.push({
        key: `density.${spName}`,
        label: `Density (${spName})`,
        valueA: formatExactValue(vA),
        valueB: formatExactValue(vB),
        units: "kg m⁻³",
      });
    }
  }

  diffs.push(...diffOtherProperties(a.otherProperties, b.otherProperties));
  return diffs;
}

type MatchableEntity = {
  id: string;
  name: string;
  sourceObjectId?: string | null;
};

/**
 * Determines whether an unmatched frozen item's source object was deleted from the live family
 * or simply removed from the target mechanism.
 */
function getMissingSourceReason<T extends MatchableEntity>(
  item: T,
  itemSource: ComparisonSource,
  otherSource: ComparisonSource,
  otherFamilyAllItems: T[],
): MissingSourceReason {
  if (!itemSource.isFrozenVersion || otherSource.isFrozenVersion) {
    return undefined;
  }
  if (!item.sourceObjectId) {
    return undefined;
  }
  const existsInOtherFamily = otherFamilyAllItems.some(
    (other) => other.id === item.sourceObjectId,
  );
  if (!existsInOtherFamily) {
    return "source-deleted";
  }
  if (otherSource.mechanism) {
    return "removed-from-mechanism";
  }
  return undefined;
}

/**
 * Matches entities by source-object link / ID first, then by exact/case-insensitive name,
 * and optionally by a custom fallback heuristic (used for reactions).
 */
function matchEntities<T extends MatchableEntity>(
  itemsA: T[],
  itemsB: T[],
  extraMatchers?: Array<{
    method: MatchMethod;
    getKeyA: (a: T) => string | null;
    getKeyB: (b: T) => string | null;
  }>,
): {
  matched: Array<{ a: T; b: T; matchMethod: MatchMethod }>;
  unmatchedA: T[];
  unmatchedB: T[];
} {
  const matched: Array<{ a: T; b: T; matchMethod: MatchMethod }> = [];
  const usedA = new Set<number>();
  const usedB = new Set<number>();

  const pair = (idxA: number, idxB: number, matchMethod: MatchMethod) => {
    usedA.add(idxA);
    usedB.add(idxB);
    matched.push({ a: itemsA[idxA], b: itemsB[idxB], matchMethod });
  };

  // Tier 1a: Direct ID match (e.g. two mechanisms in the same family)
  const bIndexById = new Map<string, number>();
  itemsB.forEach((b, idx) => bIndexById.set(b.id, idx));

  itemsA.forEach((a, idxA) => {
    if (usedA.has(idxA)) return;
    const idxB = bIndexById.get(a.id);
    if (idxB !== undefined && !usedB.has(idxB)) {
      pair(idxA, idxB, "id");
    }
  });

  // Tier 1b: Source object link match (frozen version -> live source, or live -> frozen, or two frozen versions of same source)
  const bIndexBySourceId = new Map<string, number>();
  itemsB.forEach((b, idx) => {
    if (
      !usedB.has(idx) &&
      b.sourceObjectId &&
      !bIndexBySourceId.has(b.sourceObjectId)
    ) {
      bIndexBySourceId.set(b.sourceObjectId, idx);
    }
  });

  itemsA.forEach((a, idxA) => {
    if (usedA.has(idxA)) return;

    // A is frozen copy of B: a.sourceObjectId === b.id
    if (a.sourceObjectId) {
      const idxB = bIndexById.get(a.sourceObjectId);
      if (idxB !== undefined && !usedB.has(idxB)) {
        pair(idxA, idxB, "sourceLink");
        return;
      }
    }

    // B is frozen copy of A: b.sourceObjectId === a.id
    const idxBFromA = bIndexBySourceId.get(a.id);
    if (idxBFromA !== undefined && !usedB.has(idxBFromA)) {
      pair(idxA, idxBFromA, "sourceLink");
      return;
    }

    // Both A and B are frozen copies of the same source object
    if (a.sourceObjectId) {
      const idxBShared = bIndexBySourceId.get(a.sourceObjectId);
      if (idxBShared !== undefined && !usedB.has(idxBShared)) {
        pair(idxA, idxBShared, "sourceLink");
      }
    }
  });

  // Tier 2a: Exact trimmed non-empty name match
  const matchByKey = (
    getKeyA: (a: T) => string | null,
    getKeyB: (b: T) => string | null,
    method: MatchMethod,
  ) => {
    const bBuckets = new Map<string, number[]>();
    itemsB.forEach((b, idxB) => {
      if (usedB.has(idxB)) return;
      const key = getKeyB(b);
      if (!key) return;
      const list = bBuckets.get(key) || [];
      list.push(idxB);
      bBuckets.set(key, list);
    });

    itemsA.forEach((a, idxA) => {
      if (usedA.has(idxA)) return;
      const key = getKeyA(a);
      if (!key) return;
      const bucket = bBuckets.get(key);
      if (!bucket) return;
      const idxB = bucket.find((idx) => !usedB.has(idx));
      if (idxB !== undefined) {
        pair(idxA, idxB, method);
      }
    });
  };

  matchByKey(
    (a) => a.name.trim() || null,
    (b) => b.name.trim() || null,
    "name",
  );

  // Tier 2b: Case-insensitive non-empty name match
  matchByKey(
    (a) => a.name.trim().toLowerCase() || null,
    (b) => b.name.trim().toLowerCase() || null,
    "name",
  );

  // Tier 3+: Custom fallback heuristics (e.g. reaction equation + type, then equation only)
  if (extraMatchers) {
    for (const matcher of extraMatchers) {
      matchByKey(matcher.getKeyA, matcher.getKeyB, matcher.method);
    }
  }

  const unmatchedA = itemsA.filter((_, idx) => !usedA.has(idx));
  const unmatchedB = itemsB.filter((_, idx) => !usedB.has(idx));

  return { matched, unmatchedA, unmatchedB };
}

/**
 * Compares two mechanisms (or two families / family versions) and produces a structured diff
 * of species, reactions (including per-reaction parameter diffs), and phases.
 */
export function compareMechanisms(
  sourceA: ComparisonSource,
  sourceB: ComparisonSource,
): MechanismComparisonResult {
  const speciesA = getItemsForSource(
    sourceA.family.species || [],
    sourceA.mechanism ? sourceA.mechanism.speciesIds : null,
  );
  const speciesB = getItemsForSource(
    sourceB.family.species || [],
    sourceB.mechanism ? sourceB.mechanism.speciesIds : null,
  );

  const reactionsA = getItemsForSource(
    sourceA.family.reactions || [],
    sourceA.mechanism ? sourceA.mechanism.reactionIds : null,
  );
  const reactionsB = getItemsForSource(
    sourceB.family.reactions || [],
    sourceB.mechanism ? sourceB.mechanism.reactionIds : null,
  );

  const phasesA = getItemsForSource(
    sourceA.family.phases || [],
    sourceA.mechanism ? sourceA.mechanism.phaseIds : null,
  );
  const phasesB = getItemsForSource(
    sourceB.family.phases || [],
    sourceB.mechanism ? sourceB.mechanism.phaseIds : null,
  );

  // 1. Species comparison
  const speciesMatch = matchEntities(speciesA, speciesB);
  const speciesItems: SpeciesComparisonItem[] = [
    ...speciesMatch.matched.map(({ a, b, matchMethod }) => ({
      status: "common" as const,
      speciesA: a,
      speciesB: b,
      matchMethod,
      diffs: diffSpecies(a, b),
    })),
    ...speciesMatch.unmatchedA.map((a) => ({
      status: "only-in-a" as const,
      speciesA: a,
      missingReason: getMissingSourceReason(
        a,
        sourceA,
        sourceB,
        sourceB.family.species || [],
      ),
    })),
    ...speciesMatch.unmatchedB.map((b) => ({
      status: "only-in-b" as const,
      speciesB: b,
      missingReason: getMissingSourceReason(
        b,
        sourceB,
        sourceA,
        sourceA.family.species || [],
      ),
    })),
  ];

  // 2. Reactions comparison (with equation + type and equation-only fallback heuristics)
  const allSpeciesA = sourceA.family.species || [];
  const allSpeciesB = sourceB.family.species || [];
  const allPhasesA = sourceA.family.phases || [];
  const allPhasesB = sourceB.family.phases || [];

  const reactionMatch = matchEntities(reactionsA, reactionsB, [
    {
      method: "equation",
      getKeyA: (r) =>
        `${r.type}|${canonicalReactionEquationKey(r, allSpeciesA)}`,
      getKeyB: (r) =>
        `${r.type}|${canonicalReactionEquationKey(r, allSpeciesB)}`,
    },
    {
      method: "equation",
      getKeyA: (r) => canonicalReactionEquationKey(r, allSpeciesA),
      getKeyB: (r) => canonicalReactionEquationKey(r, allSpeciesB),
    },
  ]);

  const reactionItems: ReactionComparisonItem[] = [
    ...reactionMatch.matched.map(({ a, b, matchMethod }) => {
      const { diffs, paramDiffs, otherDiffs } = diffReaction(
        a,
        b,
        allSpeciesA,
        allSpeciesB,
        allPhasesA,
        allPhasesB,
      );
      return {
        status: "common" as const,
        reactionA: a,
        reactionB: b,
        matchMethod,
        diffs,
        paramDiffs,
        otherDiffs,
      };
    }),
    ...reactionMatch.unmatchedA.map((a) => ({
      status: "only-in-a" as const,
      reactionA: a,
      missingReason: getMissingSourceReason(
        a,
        sourceA,
        sourceB,
        sourceB.family.reactions || [],
      ),
    })),
    ...reactionMatch.unmatchedB.map((b) => ({
      status: "only-in-b" as const,
      reactionB: b,
      missingReason: getMissingSourceReason(
        b,
        sourceB,
        sourceA,
        sourceA.family.reactions || [],
      ),
    })),
  ];

  // 3. Phases comparison
  const phaseMatch = matchEntities(phasesA, phasesB);
  const phaseItems: PhaseComparisonItem[] = [
    ...phaseMatch.matched.map(({ a, b, matchMethod }) => ({
      status: "common" as const,
      phaseA: a,
      phaseB: b,
      matchMethod,
      diffs: diffPhase(a, b, allSpeciesA, allSpeciesB),
    })),
    ...phaseMatch.unmatchedA.map((a) => ({
      status: "only-in-a" as const,
      phaseA: a,
      missingReason: getMissingSourceReason(
        a,
        sourceA,
        sourceB,
        sourceB.family.phases || [],
      ),
    })),
    ...phaseMatch.unmatchedB.map((b) => ({
      status: "only-in-b" as const,
      phaseB: b,
      missingReason: getMissingSourceReason(
        b,
        sourceB,
        sourceA,
        sourceA.family.phases || [],
      ),
    })),
  ];

  const summarize = <
    T extends {
      status: "only-in-a" | "only-in-b" | "common";
      diffs?: FieldDiff[];
      missingReason?: MissingSourceReason;
    },
  >(
    items: T[],
  ): CategorySummary => {
    let onlyInA = 0;
    let onlyInB = 0;
    let common = 0;
    let modified = 0;
    let identical = 0;
    let sourceDeleted = 0;

    for (const item of items) {
      if (item.status === "only-in-a") {
        onlyInA++;
        if (item.missingReason === "source-deleted") sourceDeleted++;
      } else if (item.status === "only-in-b") {
        onlyInB++;
        if (item.missingReason === "source-deleted") sourceDeleted++;
      } else {
        common++;
        if (item.diffs && item.diffs.length > 0) {
          modified++;
        } else {
          identical++;
        }
      }
    }

    return { onlyInA, onlyInB, common, modified, identical, sourceDeleted };
  };

  return {
    species: speciesItems,
    reactions: reactionItems,
    phases: phaseItems,
    summary: {
      species: summarize(speciesItems),
      reactions: summarize(reactionItems),
      phases: summarize(phaseItems),
    },
  };
}
