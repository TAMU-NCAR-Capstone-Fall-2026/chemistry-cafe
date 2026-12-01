import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  alpha,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CheckIcon from "@mui/icons-material/Check";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import CompareArrowsIcon from "@mui/icons-material/CompareArrows";
import { UUID } from "crypto";
import {
  Family,
  Mechanism,
  VerifiedMechanismVersion,
} from "../../types/chemistryModels";
import {
  getAllFamilies,
  getFamily,
  getFamilyVersion,
} from "../../API/API_GetMethods";
import { apiToFrontendFamily } from "../../helpers/backendInteractions";
import {
  buildCompareUrl,
  compareMechanisms,
  ComparisonSource,
  CompareUrlParams,
  FieldDiff,
  MatchMethod,
  MissingSourceReason,
  PhaseComparisonItem,
  ReactionComparisonItem,
  SpeciesComparisonItem,
} from "../../helpers/mechanismComparison";
import { EquationText, SpeciesName } from "../EquationText";
import {
  reactionToString,
  reactionTypeToString,
} from "../../helpers/stringify";

export type CompareViewProps = {
  /** The currently open family in the Family Editor (Side A is always this family) */
  currentFamily: Family;
  /** Initial selections (e.g., parsed from URL query params) */
  initialParams?: CompareUrlParams;
  /** Called whenever side A / side B selections change */
  onSelectionChange?: (params: CompareUrlParams) => void;
};

type SideSelection = {
  familyId: string;
  mechanismId: string;
  versionId: string;
};

type DiffFilter =
  | "all"
  | "diff"
  | "only-in-a"
  | "only-in-b"
  | "modified"
  | "identical";

function getEditableMechanisms(family: Family | undefined): Mechanism[] {
  if (!family?.mechanisms) return [];
  const verifiedCopyIds = new Set(
    (family.verifiedVersions || []).map((v) => v.mechanismId),
  );
  return family.mechanisms.filter((m) => !verifiedCopyIds.has(m.id));
}

function getVersionsForSelection(
  family: Family | undefined,
  mechanismId: string,
): VerifiedMechanismVersion[] {
  if (!family?.verifiedVersions) return [];
  if (!mechanismId) {
    return family.verifiedVersions;
  }
  return family.verifiedVersions.filter(
    (v) => v.sourceMechanismId === mechanismId || v.mechanismId === mechanismId,
  );
}

/**
 * Resolves a mechanismId that might be a snapshot copy ID back to its editable source mechanism ID
 * when displaying in the live family's mechanism dropdown.
 */
function normalizeMechanismIdForFamily(
  family: Family | undefined,
  mechanismId: string,
  versionId: string,
): string {
  if (!family || !mechanismId) return mechanismId;
  const editable = getEditableMechanisms(family);
  if (editable.some((m) => m.id === mechanismId)) {
    return mechanismId;
  }
  const matchingVersion = (family.verifiedVersions || []).find(
    (v) =>
      v.mechanismId === mechanismId ||
      (versionId && v.familyVersionId === versionId),
  );
  if (
    matchingVersion?.sourceMechanismId &&
    editable.some((m) => m.id === matchingVersion.sourceMechanismId)
  ) {
    return matchingVersion.sourceMechanismId;
  }
  return mechanismId;
}

const MatchMethodChip: React.FC<{
  method: MatchMethod;
  renamed?: boolean;
}> = ({ method, renamed }) => {
  if (method === "sourceLink" && renamed) {
    return (
      <Tooltip title="Matched via frozen object's link to its source object">
        <Chip
          label="Source link (renamed)"
          size="small"
          variant="outlined"
          color="info"
          sx={{ height: 22, fontSize: "0.7rem" }}
        />
      </Tooltip>
    );
  }
  if (method === "equation") {
    return (
      <Tooltip title="Matched by chemical equation heuristic">
        <Chip
          label="Matched by equation"
          size="small"
          variant="outlined"
          color="info"
          sx={{ height: 22, fontSize: "0.7rem" }}
        />
      </Tooltip>
    );
  }
  return null;
};

const MissingReasonChip: React.FC<{ reason?: MissingSourceReason }> = ({
  reason,
}) => {
  if (reason === "source-deleted") {
    return (
      <Tooltip title="The source object linked to this frozen version no longer exists in the live family">
        <Chip
          icon={<ErrorOutlineIcon sx={{ fontSize: 14 }} />}
          label="No longer exists"
          size="small"
          color="error"
          variant="filled"
          data-testid="source-deleted-chip"
          sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
        />
      </Tooltip>
    );
  }
  if (reason === "removed-from-mechanism") {
    return (
      <Tooltip title="Still exists in the family, but is no longer in this mechanism">
        <Chip
          icon={<WarningAmberIcon sx={{ fontSize: 14 }} />}
          label="Removed from mechanism"
          size="small"
          color="warning"
          variant="outlined"
          sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
        />
      </Tooltip>
    );
  }
  return null;
};

const FieldDiffTable: React.FC<{
  diffs: FieldDiff[];
  labelA: string;
  labelB: string;
}> = ({ diffs, labelA, labelB }) => {
  if (diffs.length === 0) return null;
  return (
    <TableContainer
      component={Box}
      sx={{
        mt: 1,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        overflowX: "auto",
      }}
    >
      <Table size="small">
        <TableHead>
          <TableRow sx={{ bgcolor: "action.hover" }}>
            <TableCell sx={{ fontWeight: 600, py: 0.5, width: "28%" }}>
              Field / Parameter
            </TableCell>
            <TableCell sx={{ fontWeight: 600, py: 0.5, width: "36%" }}>
              Side A ({labelA})
            </TableCell>
            <TableCell sx={{ fontWeight: 600, py: 0.5, width: "36%" }}>
              Side B ({labelB})
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {diffs.map((diff) => (
            <TableRow key={diff.key}>
              <TableCell sx={{ py: 0.5, fontWeight: 500 }}>
                {diff.label}
                {diff.units && (
                  <Typography
                    component="span"
                    variant="caption"
                    color="text.secondary"
                    sx={{ ml: 0.5 }}
                  >
                    [{diff.units}]
                  </Typography>
                )}
              </TableCell>
              <TableCell
                sx={{
                  py: 0.5,
                  fontFamily: "monospace",
                  fontSize: "0.82rem",
                  bgcolor: (theme) => alpha(theme.palette.error.main, 0.06),
                  wordBreak: "break-word",
                }}
              >
                {diff.valueA}
              </TableCell>
              <TableCell
                sx={{
                  py: 0.5,
                  fontFamily: "monospace",
                  fontSize: "0.82rem",
                  bgcolor: (theme) => alpha(theme.palette.success.main, 0.06),
                  wordBreak: "break-word",
                }}
              >
                {diff.valueB}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

export const CompareView: React.FC<CompareViewProps> = ({
  currentFamily,
  initialParams,
  onSelectionChange,
}) => {
  const [families, setFamilies] = useState<Family[]>(() =>
    currentFamily ? [currentFamily] : [],
  );
  const [loadingFamilies, setLoadingFamilies] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [sideA, setSideA] = useState<SideSelection>(() => ({
    familyId: currentFamily.id,
    mechanismId: initialParams?.a.mechanismId || "",
    versionId: initialParams?.a.versionId || "",
  }));

  const [sideB, setSideB] = useState<SideSelection>(() => ({
    familyId: initialParams?.b.familyId || currentFamily.id,
    mechanismId: initialParams?.b.mechanismId || "",
    versionId: initialParams?.b.versionId || "",
  }));

  // Cache of fetched frozen version Family snapshots keyed by `${familyId}:${versionId}`
  const [versionSnapshots, setVersionSnapshots] = useState<
    Record<string, Family>
  >({});
  const versionSnapshotsRef = useRef<Record<string, Family>>({});
  const [loadingSnapshots, setLoadingSnapshots] = useState<boolean>(false);
  const fetchingSnapshotsRef = useRef<Set<string>>(new Set());
  const initializedDefaultsRef = useRef<boolean>(false);

  // UI filter state
  const [activeTab, setActiveTab] = useState<
    "reactions" | "species" | "phases"
  >("reactions");
  const [diffFilter, setDiffFilter] = useState<DiffFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Load all accessible families + local drafts + any families referenced in URL params
  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      setLoadingFamilies(true);
      setLoadError(null);
      try {
        const localFamilies: Family[] = (() => {
          try {
            return JSON.parse(localStorage.getItem("localFamilies") || "[]");
          } catch {
            return [];
          }
        })();

        let dbFamilies: Family[] = [];
        try {
          const apiFams = await getAllFamilies("?expand=true");
          dbFamilies = apiFams.map(apiToFrontendFamily);
        } catch (err) {
          console.error("Failed to fetch families list:", err);
          if (!currentFamily && localFamilies.length === 0) {
            setLoadError("Failed to load families for comparison.");
          }
        }

        const byId = new Map<string, Family>();
        for (const fam of dbFamilies) byId.set(fam.id, fam);
        for (const fam of localFamilies) {
          if (!byId.has(fam.id)) byId.set(fam.id, fam);
        }
        if (currentFamily) {
          byId.set(currentFamily.id, currentFamily);
        }

        // Fetch any families referenced in initialParams that weren't in the list
        const neededIds = [
          initialParams?.a.familyId,
          initialParams?.b.familyId,
        ].filter((id): id is string => Boolean(id) && !byId.has(id!));

        for (const id of Array.from(new Set(neededIds))) {
          try {
            const apiFam = await getFamily(id as UUID);
            if (apiFam) {
              const frontFam = apiToFrontendFamily(apiFam);
              byId.set(frontFam.id, frontFam);
            }
          } catch (err) {
            console.error(`Failed to load family ${id}:`, err);
          }
        }

        if (cancelled) return;
        const merged = Array.from(byId.values()).sort((a, b) =>
          a.name.localeCompare(b.name),
        );
        setFamilies(merged);

        // Set sensible defaults when no explicit compare URL params were provided
        if (!initializedDefaultsRef.current) {
          initializedDefaultsRef.current = true;
          const hasExplicitCompareParams = Boolean(
            initialParams?.a.mechanismId ||
              initialParams?.a.versionId ||
              initialParams?.b.familyId ||
              initialParams?.b.mechanismId ||
              initialParams?.b.versionId,
          );
          if (!hasExplicitCompareParams) {
            const editable = getEditableMechanisms(currentFamily);
            if (editable.length >= 2) {
              setSideA({
                familyId: currentFamily.id,
                mechanismId: editable[0].id,
                versionId: "",
              });
              setSideB({
                familyId: currentFamily.id,
                mechanismId: editable[1].id,
                versionId: "",
              });
            } else if (editable.length === 1) {
              const mech = editable[0];
              const versions = getVersionsForSelection(currentFamily, mech.id);
              if (versions.length > 0) {
                setSideA({
                  familyId: currentFamily.id,
                  mechanismId: mech.id,
                  versionId: versions[0].familyVersionId,
                });
                setSideB({
                  familyId: currentFamily.id,
                  mechanismId: mech.id,
                  versionId: "",
                });
              } else {
                setSideA({
                  familyId: currentFamily.id,
                  mechanismId: mech.id,
                  versionId: "",
                });
                setSideB({
                  familyId: currentFamily.id,
                  mechanismId: mech.id,
                  versionId: "",
                });
              }
            }
          }
        }
      } finally {
        if (!cancelled) setLoadingFamilies(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [currentFamily, initialParams?.a.familyId, initialParams?.b.familyId]);

  // Fetch frozen version snapshots whenever sideA or sideB references a versionId
  useEffect(() => {
    const pairs: Array<{ familyId: string; versionId: string }> = [];
    if (sideA.familyId && sideA.versionId) {
      pairs.push({ familyId: sideA.familyId, versionId: sideA.versionId });
    }
    if (sideB.familyId && sideB.versionId) {
      pairs.push({ familyId: sideB.familyId, versionId: sideB.versionId });
    }

    const toFetch = pairs.filter(({ familyId, versionId }) => {
      const key = `${familyId}:${versionId}`;
      return (
        !versionSnapshotsRef.current[key] &&
        !fetchingSnapshotsRef.current.has(key)
      );
    });

    if (toFetch.length === 0) return;

    let cancelled = false;
    setLoadingSnapshots(true);

    Promise.all(
      toFetch.map(async ({ familyId, versionId }) => {
        const key = `${familyId}:${versionId}`;
        fetchingSnapshotsRef.current.add(key);
        try {
          const apiFam = await getFamilyVersion(
            familyId as UUID,
            versionId as UUID,
          );
          if (apiFam && !cancelled) {
            const frontFam = apiToFrontendFamily(apiFam);
            versionSnapshotsRef.current[key] = frontFam;
            setVersionSnapshots((prev) => ({ ...prev, [key]: frontFam }));
          }
        } catch (err) {
          console.error(`Failed to fetch version snapshot ${key}:`, err);
          if (!cancelled) {
            setLoadError(
              "Failed to load one of the selected verified version snapshots.",
            );
          }
        } finally {
          fetchingSnapshotsRef.current.delete(key);
        }
      }),
    ).finally(() => {
      if (!cancelled) setLoadingSnapshots(false);
    });

    return () => {
      cancelled = true;
    };
  }, [sideA.familyId, sideA.versionId, sideB.familyId, sideB.versionId]);

  // Notify parent when selection changes (for URL synchronization)
  useEffect(() => {
    if (!onSelectionChange) return;
    onSelectionChange({
      a: {
        familyId: sideA.familyId || undefined,
        mechanismId: sideA.mechanismId || undefined,
        versionId: sideA.versionId || undefined,
      },
      b: {
        familyId: sideB.familyId || undefined,
        mechanismId: sideB.mechanismId || undefined,
        versionId: sideB.versionId || undefined,
      },
    });
  }, [sideA, sideB, onSelectionChange]);

  const familyById = useMemo(() => {
    const map = new Map<string, Family>();
    for (const f of families) map.set(f.id, f);
    return map;
  }, [families]);

  // Build resolved ComparisonSource for a side
  const resolveSide = useCallback(
    (selection: SideSelection): ComparisonSource | null => {
      if (!selection.familyId) return null;
      const baseFamily = familyById.get(selection.familyId);
      if (!baseFamily) return null;

      if (selection.versionId) {
        const snapKey = `${selection.familyId}:${selection.versionId}`;
        const snapshotFamily = versionSnapshots[snapKey];
        if (!snapshotFamily) return null;

        const versionMeta = (baseFamily.verifiedVersions || []).find(
          (v) => v.familyVersionId === selection.versionId,
        );

        let snapMech: Mechanism | null = null;
        if (selection.mechanismId) {
          snapMech =
            snapshotFamily.mechanisms.find(
              (m) =>
                m.id === selection.mechanismId ||
                m.id === versionMeta?.mechanismId ||
                m.sourceObjectId === selection.mechanismId,
            ) ||
            snapshotFamily.mechanisms[0] ||
            null;
        } else if (versionMeta) {
          snapMech =
            snapshotFamily.mechanisms.find(
              (m) => m.id === versionMeta.mechanismId,
            ) ||
            snapshotFamily.mechanisms[0] ||
            null;
        }

        const versionLabel =
          versionMeta?.name ||
          (versionMeta?.verifiedDate
            ? `Verified ${versionMeta.verifiedDate.slice(0, 10)}`
            : "Verified Version");

        return {
          label: `${baseFamily.name} / ${versionLabel}`,
          family: snapshotFamily,
          mechanism: snapMech,
          isFrozenVersion: true,
          verifiedVersion: versionMeta || null,
        };
      }

      // Live (latest) family / mechanism
      const normalizedMechId = normalizeMechanismIdForFamily(
        baseFamily,
        selection.mechanismId,
        "",
      );
      const mech = normalizedMechId
        ? baseFamily.mechanisms.find((m) => m.id === normalizedMechId) || null
        : null;

      return {
        label: mech
          ? `${baseFamily.name} / ${mech.name}`
          : `${baseFamily.name} (All)`,
        family: baseFamily,
        mechanism: mech,
        isFrozenVersion: false,
        verifiedVersion: null,
      };
    },
    [familyById, versionSnapshots],
  );

  const sourceA = useMemo(() => resolveSide(sideA), [resolveSide, sideA]);
  const sourceB = useMemo(() => resolveSide(sideB), [resolveSide, sideB]);

  const comparison = useMemo(() => {
    if (!sourceA || !sourceB) return null;
    return compareMechanisms(sourceA, sourceB);
  }, [sourceA, sourceB]);

  const shareableUrl = useMemo(() => {
    const relative = buildCompareUrl({
      a: {
        familyId: sideA.familyId || undefined,
        mechanismId: sideA.mechanismId || undefined,
        versionId: sideA.versionId || undefined,
      },
      b: {
        familyId: sideB.familyId || undefined,
        mechanismId: sideB.mechanismId || undefined,
        versionId: sideB.versionId || undefined,
      },
    });
    return `${window.location.origin}${relative}`;
  }, [sideA, sideB]);

  const baseFamilyA = familyById.get(sideA.familyId) ?? currentFamily;
  const baseFamilyB = familyById.get(sideB.familyId);
  const bothFamiliesPublic = Boolean(
    baseFamilyA?.isInDatabase &&
      baseFamilyA?.isPublic &&
      baseFamilyB?.isInDatabase &&
      baseFamilyB?.isPublic,
  );
  const canSwapSides = sideB.familyId === currentFamily.id;

  const handleCopyShareLink = async () => {
    if (!bothFamiliesPublic) return;
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback for environments without clipboard API
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleSwapSides = () => {
    if (!canSwapSides) return;
    setSideA(sideB);
    setSideB(sideA);
  };

  // Filter helpers
  const matchesFilter = (
    status: "only-in-a" | "only-in-b" | "common",
    diffCount: number,
  ): boolean => {
    switch (diffFilter) {
      case "all":
        return true;
      case "diff":
        return status !== "common" || diffCount > 0;
      case "only-in-a":
        return status === "only-in-a";
      case "only-in-b":
        return status === "only-in-b";
      case "modified":
        return status === "common" && diffCount > 0;
      case "identical":
        return status === "common" && diffCount === 0;
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSpecies = useMemo(() => {
    if (!comparison) return [];
    return comparison.species.filter((item) => {
      const diffCount = item.status === "common" ? item.diffs.length : 0;
      if (!matchesFilter(item.status, diffCount)) return false;
      if (!normalizedQuery) return true;
      const names =
        item.status === "common"
          ? [item.speciesA.name, item.speciesB.name]
          : item.status === "only-in-a"
            ? [item.speciesA.name]
            : [item.speciesB.name];
      return names.some((n) => n.toLowerCase().includes(normalizedQuery));
    });
  }, [comparison, diffFilter, normalizedQuery]);

  const filteredReactions = useMemo(() => {
    if (!comparison || !sourceA || !sourceB) return [];
    return comparison.reactions.filter((item) => {
      const diffCount = item.status === "common" ? item.diffs.length : 0;
      if (!matchesFilter(item.status, diffCount)) return false;
      if (!normalizedQuery) return true;
      const texts: string[] = [];
      if (item.status === "only-in-a" || item.status === "common") {
        texts.push(
          item.reactionA.name,
          reactionTypeToString(item.reactionA.type),
          reactionToString(item.reactionA, sourceA.family.species),
        );
      }
      if (item.status === "only-in-b" || item.status === "common") {
        texts.push(
          item.reactionB.name,
          reactionTypeToString(item.reactionB.type),
          reactionToString(item.reactionB, sourceB.family.species),
        );
      }
      return texts.some((t) => t.toLowerCase().includes(normalizedQuery));
    });
  }, [comparison, sourceA, sourceB, diffFilter, normalizedQuery]);

  const filteredPhases = useMemo(() => {
    if (!comparison) return [];
    return comparison.phases.filter((item) => {
      const diffCount = item.status === "common" ? item.diffs.length : 0;
      if (!matchesFilter(item.status, diffCount)) return false;
      if (!normalizedQuery) return true;
      const names =
        item.status === "common"
          ? [item.phaseA.name, item.phaseB.name]
          : item.status === "only-in-a"
            ? [item.phaseA.name]
            : [item.phaseB.name];
      return names.some((n) => n.toLowerCase().includes(normalizedQuery));
    });
  }, [comparison, diffFilter, normalizedQuery]);

  const renderSideSelector = (
    title: string,
    sideKey: "a" | "b",
    selection: SideSelection,
    setSelection: React.Dispatch<React.SetStateAction<SideSelection>>,
  ) => {
    const selectedFamily = familyById.get(selection.familyId);
    const editableMechs = getEditableMechanisms(selectedFamily);
    const displayMechId = normalizeMechanismIdForFamily(
      selectedFamily,
      selection.mechanismId,
      selection.versionId,
    );
    const hasDisplayMechInEditable = editableMechs.some(
      (m) => m.id === displayMechId,
    );
    const versions = getVersionsForSelection(
      selectedFamily,
      hasDisplayMechInEditable ? displayMechId : "",
    );

    return (
      <Paper
        variant="outlined"
        sx={{
          p: 2,
          flex: 1,
          minWidth: 260,
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
        }}
        data-testid={`compare-side-${sideKey}`}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {title}
          </Typography>
        </Box>

        {/* Family selector: Side A is fixed to the current family; Side B can pick any family */}
        {sideKey === "a" ? (
          <TextField
            size="small"
            fullWidth
            label="Family"
            value={
              selectedFamily
                ? `${selectedFamily.name}${!selectedFamily.isInDatabase ? " (Draft)" : ""}`
                : ""
            }
            InputProps={{ readOnly: true }}
            disabled
            inputProps={{ "data-testid": "compare-family-display-a" }}
          />
        ) : (
          <FormControl size="small" fullWidth>
            <InputLabel id={`compare-family-${sideKey}-label`}>
              Family
            </InputLabel>
            <Select
              labelId={`compare-family-${sideKey}-label`}
              label="Family"
              value={selectedFamily ? selection.familyId : ""}
              inputProps={{ "data-testid": `compare-family-select-${sideKey}` }}
              onChange={(e) => {
                const newFamilyId = e.target.value;
                const newFam = familyById.get(newFamilyId);
                const firstMech = getEditableMechanisms(newFam)[0];
                setSelection({
                  familyId: newFamilyId,
                  mechanismId: firstMech?.id || "",
                  versionId: "",
                });
              }}
            >
              {families.map((fam) => (
                <MenuItem key={fam.id} value={fam.id}>
                  {fam.name}
                  {!fam.isInDatabase ? " (Draft)" : ""}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        {/* Mechanism selector */}
        <FormControl size="small" fullWidth disabled={!selectedFamily}>
          <InputLabel id={`compare-mechanism-${sideKey}-label`}>
            Mechanism
          </InputLabel>
          <Select
            labelId={`compare-mechanism-${sideKey}-label`}
            label="Mechanism"
            value={hasDisplayMechInEditable ? displayMechId : ""}
            inputProps={{
              "data-testid": `compare-mechanism-select-${sideKey}`,
            }}
            onChange={(e) => {
              setSelection((prev) => ({
                ...prev,
                mechanismId: e.target.value,
                versionId: "",
              }));
            }}
          >
            <MenuItem value="">
              <em>Entire family (all items)</em>
            </MenuItem>
            {editableMechs.map((mech) => (
              <MenuItem key={mech.id} value={mech.id}>
                {mech.name || "<No Name>"}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        {/* Version selector */}
        <FormControl size="small" fullWidth disabled={!selectedFamily}>
          <InputLabel id={`compare-version-${sideKey}-label`}>
            Version
          </InputLabel>
          <Select
            labelId={`compare-version-${sideKey}-label`}
            label="Version"
            value={
              versions.some((v) => v.familyVersionId === selection.versionId)
                ? selection.versionId
                : ""
            }
            inputProps={{ "data-testid": `compare-version-select-${sideKey}` }}
            onChange={(e) => {
              const newVersionId = e.target.value;
              setSelection((prev) => ({
                ...prev,
                versionId: newVersionId,
              }));
            }}
          >
            <MenuItem value="">Latest (current)</MenuItem>
            {versions.map((v) => {
              const dateStr = v.verifiedDate ? v.verifiedDate.slice(0, 10) : "";
              const suffix = v.isDeprecated
                ? " [Deprecated]"
                : v.isArchived
                  ? " [Archived]"
                  : "";
              return (
                <MenuItem key={v.id} value={v.familyVersionId}>
                  {v.name} ({dateStr}){suffix}
                </MenuItem>
              );
            })}
          </Select>
        </FormControl>
      </Paper>
    );
  };

  const renderSpeciesCard = (item: SpeciesComparisonItem, index: number) => {
    const isOnlyA = item.status === "only-in-a";
    const isOnlyB = item.status === "only-in-b";
    const isModified = item.status === "common" && item.diffs.length > 0;
    const primarySpecies = isOnlyB ? item.speciesB : item.speciesA;

    const borderColor = isOnlyA
      ? "error.main"
      : isOnlyB
        ? "success.main"
        : isModified
          ? "warning.main"
          : "divider";

    return (
      <Paper
        key={`species-${primarySpecies.id}-${index}`}
        variant="outlined"
        sx={{
          p: 1.5,
          borderLeft: "4px solid",
          borderLeftColor: borderColor,
        }}
        data-testid={`species-diff-row-${item.status}`}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            <SpeciesName name={primarySpecies.name} />
            {item.status === "common" &&
              item.speciesA.name !== item.speciesB.name && (
                <>
                  {" → "}
                  <SpeciesName name={item.speciesB.name} />
                </>
              )}
          </Typography>

          {isOnlyA && (
            <Chip
              label="Only in A"
              size="small"
              color="error"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {isOnlyB && (
            <Chip
              label="Only in B"
              size="small"
              color="success"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {item.status === "common" && isModified && (
            <Chip
              label={`Modified (${item.diffs.length} ${item.diffs.length === 1 ? "field" : "fields"})`}
              size="small"
              color="warning"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {item.status === "common" && !isModified && (
            <Chip
              label="Identical"
              size="small"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem" }}
            />
          )}

          {(isOnlyA || isOnlyB) && (
            <MissingReasonChip reason={item.missingReason} />
          )}

          {item.status === "common" && (
            <MatchMethodChip
              method={item.matchMethod}
              renamed={item.speciesA.name !== item.speciesB.name}
            />
          )}
        </Box>

        {item.status === "common" &&
          item.diffs.length > 0 &&
          sourceA &&
          sourceB && (
            <FieldDiffTable
              diffs={item.diffs}
              labelA={sourceA.label}
              labelB={sourceB.label}
            />
          )}
      </Paper>
    );
  };

  const renderReactionCard = (item: ReactionComparisonItem, index: number) => {
    if (!sourceA || !sourceB) return null;
    const isOnlyA = item.status === "only-in-a";
    const isOnlyB = item.status === "only-in-b";
    const isModified = item.status === "common" && item.diffs.length > 0;
    const primaryReaction = isOnlyB ? item.reactionB : item.reactionA;
    const primarySpecies = isOnlyB
      ? sourceB.family.species
      : sourceA.family.species;

    const borderColor = isOnlyA
      ? "error.main"
      : isOnlyB
        ? "success.main"
        : isModified
          ? "warning.main"
          : "divider";

    return (
      <Paper
        key={`reaction-${primaryReaction.id}-${index}`}
        variant="outlined"
        sx={{
          p: 1.5,
          borderLeft: "4px solid",
          borderLeftColor: borderColor,
        }}
        data-testid={`reaction-diff-row-${item.status}`}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            <EquationText reaction={primaryReaction} species={primarySpecies} />
          </Typography>

          {primaryReaction.name && (
            <Typography variant="body2" color="text.secondary">
              ({primaryReaction.name})
            </Typography>
          )}

          <Chip
            label={reactionTypeToString(primaryReaction.type)}
            size="small"
            variant="outlined"
            sx={{ height: 22, fontSize: "0.72rem" }}
          />

          {isOnlyA && (
            <Chip
              label="Only in A"
              size="small"
              color="error"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {isOnlyB && (
            <Chip
              label="Only in B"
              size="small"
              color="success"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {item.status === "common" && isModified && (
            <Chip
              label={
                item.paramDiffs.length > 0
                  ? `Modified (${item.paramDiffs.length} param ${item.paramDiffs.length === 1 ? "diff" : "diffs"}${item.otherDiffs.length > 0 ? `, ${item.otherDiffs.length} other` : ""})`
                  : `Modified (${item.diffs.length} ${item.diffs.length === 1 ? "field" : "fields"})`
              }
              size="small"
              color="warning"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {item.status === "common" && !isModified && (
            <Chip
              label="Identical"
              size="small"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem" }}
            />
          )}

          {(isOnlyA || isOnlyB) && (
            <MissingReasonChip reason={item.missingReason} />
          )}

          {item.status === "common" && (
            <MatchMethodChip
              method={item.matchMethod}
              renamed={item.reactionA.name !== item.reactionB.name}
            />
          )}
        </Box>

        {item.status === "common" && item.diffs.length > 0 && (
          <FieldDiffTable
            diffs={item.diffs}
            labelA={sourceA.label}
            labelB={sourceB.label}
          />
        )}
      </Paper>
    );
  };

  const renderPhaseCard = (item: PhaseComparisonItem, index: number) => {
    const isOnlyA = item.status === "only-in-a";
    const isOnlyB = item.status === "only-in-b";
    const isModified = item.status === "common" && item.diffs.length > 0;
    const primaryPhase = isOnlyB ? item.phaseB : item.phaseA;

    const borderColor = isOnlyA
      ? "error.main"
      : isOnlyB
        ? "success.main"
        : isModified
          ? "warning.main"
          : "divider";

    return (
      <Paper
        key={`phase-${primaryPhase.id}-${index}`}
        variant="outlined"
        sx={{
          p: 1.5,
          borderLeft: "4px solid",
          borderLeftColor: borderColor,
        }}
        data-testid={`phase-diff-row-${item.status}`}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            {primaryPhase.name}
            {item.status === "common" &&
              item.phaseA.name !== item.phaseB.name &&
              ` → ${item.phaseB.name}`}
          </Typography>

          {isOnlyA && (
            <Chip
              label="Only in A"
              size="small"
              color="error"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {isOnlyB && (
            <Chip
              label="Only in B"
              size="small"
              color="success"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {item.status === "common" && isModified && (
            <Chip
              label={`Modified (${item.diffs.length} ${item.diffs.length === 1 ? "field" : "fields"})`}
              size="small"
              color="warning"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem", fontWeight: 600 }}
            />
          )}
          {item.status === "common" && !isModified && (
            <Chip
              label="Identical"
              size="small"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem" }}
            />
          )}

          {(isOnlyA || isOnlyB) && (
            <MissingReasonChip reason={item.missingReason} />
          )}

          {item.status === "common" && (
            <MatchMethodChip
              method={item.matchMethod}
              renamed={item.phaseA.name !== item.phaseB.name}
            />
          )}
        </Box>

        {item.status === "common" &&
          item.diffs.length > 0 &&
          sourceA &&
          sourceB && (
            <FieldDiffTable
              diffs={item.diffs}
              labelA={sourceA.label}
              labelB={sourceB.label}
            />
          )}
      </Paper>
    );
  };

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", gap: 2, width: "100%" }}
      data-testid="compare-view"
    >
      {/* Header Row */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 1.5,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <CompareArrowsIcon color="primary" />
          <Typography variant="h6" sx={{ fontWeight: 600 }}>
            Compare Mechanisms &amp; Versions
          </Typography>
        </Box>

        <Tooltip
          title={
            !bothFamiliesPublic
              ? "Shareable links are only available when both families are public"
              : ""
          }
        >
          <span>
            <Button
              variant="outlined"
              size="small"
              startIcon={copiedLink ? <CheckIcon /> : <ContentCopyIcon />}
              onClick={handleCopyShareLink}
              disabled={!bothFamiliesPublic}
              data-testid="copy-share-link-button"
              sx={{ textTransform: "none" }}
            >
              {copiedLink ? "Link copied!" : "Copy shareable link"}
            </Button>
          </span>
        </Tooltip>
      </Box>

      {loadError && (
        <Alert severity="error" onClose={() => setLoadError(null)}>
          {loadError}
        </Alert>
      )}

      {/* Side A & Side B Selectors */}
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          alignItems: { xs: "stretch", md: "center" },
          gap: 1.5,
        }}
      >
        {renderSideSelector("Side A (Base)", "a", sideA, setSideA)}

        <Box sx={{ display: "flex", justifyContent: "center" }}>
          <Tooltip
            title={
              canSwapSides
                ? "Swap Side A and Side B"
                : "Swap is available when comparing within the same family"
            }
          >
            <span>
              <IconButton
                onClick={handleSwapSides}
                disabled={!canSwapSides}
                aria-label="Swap Side A and Side B"
                data-testid="swap-sides-button"
                color="primary"
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                <SwapHorizIcon />
              </IconButton>
            </span>
          </Tooltip>
        </Box>

        {renderSideSelector("Side B (Target)", "b", sideB, setSideB)}
      </Box>

      {/* Loading Indicator */}
      {(loadingFamilies || loadingSnapshots) && (
        <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
          <CircularProgress size={32} />
        </Box>
      )}

      {/* Prompt when one side is unselected */}
      {!loadingFamilies && !loadingSnapshots && (!sourceA || !sourceB) && (
        <Paper
          variant="outlined"
          sx={{ p: 4, textAlign: "center", color: "text.secondary" }}
        >
          <Typography variant="body1">
            Select a family (and optionally a mechanism and version) for both
            Side A and Side B to compare them.
          </Typography>
        </Paper>
      )}

      {/* Comparison Results */}
      {!loadingFamilies &&
        !loadingSnapshots &&
        comparison &&
        sourceA &&
        sourceB && (
          <>
            {/* Summary Banner */}
            <Paper
              variant="outlined"
              sx={{ p: 2 }}
              data-testid="compare-summary"
            >
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" },
                  gap: 2,
                }}
              >
                {(
                  [
                    { label: "Reactions", stats: comparison.summary.reactions },
                    { label: "Species", stats: comparison.summary.species },
                    { label: "Phases", stats: comparison.summary.phases },
                  ] as const
                ).map(({ label, stats }) => (
                  <Box key={label}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: 0.5,
                        display: "block",
                        mb: 0.75,
                      }}
                    >
                      {label}
                    </Typography>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                      <Chip
                        label={`Only in A: ${stats.onlyInA}`}
                        size="small"
                        color={stats.onlyInA > 0 ? "error" : "default"}
                        variant="outlined"
                      />
                      <Chip
                        label={`Only in B: ${stats.onlyInB}`}
                        size="small"
                        color={stats.onlyInB > 0 ? "success" : "default"}
                        variant="outlined"
                      />
                      <Chip
                        label={`Common: ${stats.common}`}
                        size="small"
                        variant="outlined"
                      />
                      {stats.modified > 0 && (
                        <Chip
                          label={`Modified: ${stats.modified}`}
                          size="small"
                          color="warning"
                          variant="outlined"
                        />
                      )}
                      {stats.sourceDeleted > 0 && (
                        <Chip
                          label={`No longer exist: ${stats.sourceDeleted}`}
                          size="small"
                          color="error"
                          variant="filled"
                        />
                      )}
                    </Box>
                  </Box>
                ))}
              </Box>
            </Paper>

            {/* Category Tabs & Filters */}
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                gap: 1.5,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 1.5,
                  borderBottom: 1,
                  borderColor: "divider",
                }}
              >
                <Tabs
                  value={activeTab}
                  onChange={(_, val) => setActiveTab(val)}
                  aria-label="Comparison categories"
                >
                  <Tab
                    value="reactions"
                    label={`Reactions (${comparison.reactions.length})`}
                    data-testid="compare-tab-reactions"
                  />
                  <Tab
                    value="species"
                    label={`Species (${comparison.species.length})`}
                    data-testid="compare-tab-species"
                  />
                  <Tab
                    value="phases"
                    label={`Phases (${comparison.phases.length})`}
                    data-testid="compare-tab-phases"
                  />
                </Tabs>

                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    pb: { xs: 1, sm: 0 },
                    flexWrap: "wrap",
                  }}
                >
                  <FormControl size="small" sx={{ minWidth: 160 }}>
                    <InputLabel id="compare-filter-label">Show</InputLabel>
                    <Select
                      labelId="compare-filter-label"
                      label="Show"
                      value={diffFilter}
                      inputProps={{ "data-testid": "compare-filter-select" }}
                      onChange={(e) =>
                        setDiffFilter(e.target.value as DiffFilter)
                      }
                    >
                      <MenuItem value="all">All items</MenuItem>
                      <MenuItem value="diff">Differences only</MenuItem>
                      <MenuItem value="only-in-a">Only in A</MenuItem>
                      <MenuItem value="only-in-b">Only in B</MenuItem>
                      <MenuItem value="modified">Common (modified)</MenuItem>
                      <MenuItem value="identical">Common (identical)</MenuItem>
                    </Select>
                  </FormControl>

                  <TextField
                    size="small"
                    placeholder="Filter by name or equation..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    sx={{ minWidth: 220 }}
                    inputProps={{ "data-testid": "compare-search-input" }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" color="action" />
                        </InputAdornment>
                      ),
                      endAdornment: searchQuery ? (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            aria-label="Clear search"
                            onClick={() => setSearchQuery("")}
                          >
                            <ClearIcon fontSize="small" />
                          </IconButton>
                        </InputAdornment>
                      ) : null,
                    }}
                  />
                </Box>
              </Box>

              <Divider sx={{ display: "none" }} />

              {/* Tab Panels */}
              {activeTab === "reactions" && (
                <Box
                  sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}
                >
                  {filteredReactions.length === 0 ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ py: 4, textAlign: "center" }}
                    >
                      No reactions match the current filter.
                    </Typography>
                  ) : (
                    filteredReactions.map(renderReactionCard)
                  )}
                </Box>
              )}

              {activeTab === "species" && (
                <Box
                  sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}
                >
                  {filteredSpecies.length === 0 ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ py: 4, textAlign: "center" }}
                    >
                      No species match the current filter.
                    </Typography>
                  ) : (
                    filteredSpecies.map(renderSpeciesCard)
                  )}
                </Box>
              )}

              {activeTab === "phases" && (
                <Box
                  sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}
                >
                  {filteredPhases.length === 0 ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ py: 4, textAlign: "center" }}
                    >
                      No phases match the current filter.
                    </Typography>
                  ) : (
                    filteredPhases.map(renderPhaseCard)
                  )}
                </Box>
              )}
            </Box>
          </>
        )}
    </Box>
  );
};
