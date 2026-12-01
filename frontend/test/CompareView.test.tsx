import {
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { UUID } from "crypto";
import { CompareView } from "../src/components/familyEditor/CompareView";
import { VerifiedVersionsList } from "../src/components/familyEditor/VerifiedVersionsList";
import { AuthProvider } from "../src/components/AuthContext";
import * as APIGetMethods from "../src/API/API_GetMethods";
import { APIFamily } from "../src/API/API_Interfaces";
import { apiToFrontendFamily } from "../src/helpers/backendInteractions";
import { Family, Mechanism } from "../src/types/chemistryModels";

vi.mock("../src/API/API_GetMethods", () => ({
  getAllFamilies: vi.fn(),
  getFamily: vi.fn(),
  getFamilyVersion: vi.fn(),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

const uuid = (n: number): UUID =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}` as UUID;

const mockApiFamilyA: APIFamily = {
  id: uuid(1000),
  name: "Family Alpha",
  description: "First family",
  isPublic: true,
  owner: { id: uuid(999), username: "tester", role: "User" },
  species: [
    { id: uuid(1), name: "O3", description: "", molecularWeight: 0.048 },
    { id: uuid(2), name: "NO", description: "", molecularWeight: 0.03 },
    { id: uuid(3), name: "OH", description: "", molecularWeight: 0.017 },
    { id: uuid(4), name: "KEPT_IN_FAM", description: "" },
  ],
  reactions: [
    {
      id: uuid(10),
      name: "R1",
      reactionType: "ARRHENIUS",
      reactants: [{ speciesId: uuid(1), coefficient: 1 }],
      products: [{ speciesId: uuid(2), coefficient: 1 }],
      arrhenius: { a: 1.5e-12, c: -1300 },
    },
    {
      id: uuid(11),
      name: "R_Alpha_Only",
      reactionType: "FIRST_ORDER_LOSS",
      reactants: [{ speciesId: uuid(3), coefficient: 1 }],
      products: [],
      firstOrderLoss: { scalingFactor: 1.0 },
    },
    {
      id: uuid(12),
      name: "",
      reactionType: "ARRHENIUS",
      reactants: [{ speciesId: uuid(2), coefficient: 1 }],
      products: [{ speciesId: uuid(1), coefficient: 1 }],
      arrhenius: { a: 5e-12 },
    },
  ],
  phases: [
    {
      id: uuid(30),
      name: "gas",
      description: "Gas phase A",
      speciesIds: [uuid(1)],
    },
    {
      id: uuid(31),
      name: "aerosol_only_A",
      description: "",
      speciesIds: [uuid(3)],
    },
  ],
  mechanisms: [
    {
      id: uuid(20),
      name: "Mech Alpha",
      description: "",
      familyId: uuid(1000),
      speciesIds: [uuid(1), uuid(2), uuid(3)],
      reactionIds: [uuid(10), uuid(11), uuid(12)],
      phaseIds: [uuid(30), uuid(31)],
    },
  ],
  verifiedVersions: [
    {
      id: uuid(500),
      familyId: uuid(1000),
      familyVersionId: uuid(501),
      sourceMechanismId: uuid(20),
      mechanismId: uuid(520),
      name: "Alpha-v1",
      verifiedDate: "2026-11-01T00:00:00Z",
      verifierId: uuid(999),
      verifierUsername: "verifier1",
      isDeprecated: false,
      isArchived: false,
    },
    {
      id: uuid(502),
      familyId: uuid(1000),
      familyVersionId: uuid(503),
      sourceMechanismId: uuid(20),
      mechanismId: uuid(521),
      name: "Alpha-v0",
      verifiedDate: "2026-10-01T00:00:00Z",
      verifierId: uuid(999),
      verifierUsername: "verifier1",
      isDeprecated: true,
      isArchived: false,
    },
  ],
};

const mockApiFamilyB: APIFamily = {
  id: uuid(2000),
  name: "Family Beta",
  description: "Second family",
  isPublic: true,
  owner: { id: uuid(999), username: "tester", role: "User" },
  species: [
    { id: uuid(101), name: "O3", description: "", molecularWeight: 0.048 },
    { id: uuid(102), name: "NO", description: "", molecularWeight: 0.031 },
    { id: uuid(103), name: "HO2", description: "", molecularWeight: 0.033 },
  ],
  reactions: [
    {
      id: uuid(110),
      name: "R1",
      reactionType: "ARRHENIUS",
      reactants: [{ speciesId: uuid(101), coefficient: 1 }],
      products: [{ speciesId: uuid(102), coefficient: 1 }],
      arrhenius: { a: 2.5e-12, c: -1300 },
    },
    {
      id: uuid(112),
      name: "",
      reactionType: "ARRHENIUS",
      reactants: [{ speciesId: uuid(102), coefficient: 1 }],
      products: [{ speciesId: uuid(101), coefficient: 1 }],
      arrhenius: { a: 5e-12 },
    },
    {
      id: uuid(113),
      name: "R_Beta_Only",
      reactionType: "EMISSION",
      reactants: [],
      products: [{ speciesId: uuid(103), coefficient: 1 }],
      emission: { scalingFactor: 2.0 },
    },
  ],
  phases: [
    {
      id: uuid(130),
      name: "gas",
      description: "Gas phase B",
      speciesIds: [uuid(101)],
    },
    {
      id: uuid(131),
      name: "aqueous_only_B",
      description: "",
      speciesIds: [uuid(103)],
    },
  ],
  mechanisms: [
    {
      id: uuid(120),
      name: "Mech Beta",
      description: "",
      familyId: uuid(2000),
      speciesIds: [uuid(101), uuid(102), uuid(103)],
      reactionIds: [uuid(110), uuid(112), uuid(113)],
      phaseIds: [uuid(130), uuid(131)],
    },
  ],
  verifiedVersions: [],
};

const mockApiPrivateFamilyB: APIFamily = {
  ...mockApiFamilyB,
  id: uuid(3000),
  name: "Private Beta",
  isPublic: false,
};

const mockFrozenVersionAlpha: APIFamily = {
  ...mockApiFamilyA,
  species: [
    {
      id: uuid(601),
      sourceObjectId: uuid(1),
      name: "O3_old",
      description: "",
      molecularWeight: 0.048,
    },
    {
      id: uuid(602),
      sourceObjectId: uuid(9999), // Source object deleted in live family!
      name: "DELETED_SP",
      description: "",
    },
    {
      id: uuid(603),
      sourceObjectId: uuid(4), // Still in live family, just removed from mechanism
      name: "KEPT_IN_FAM",
      description: "",
    },
  ],
  reactions: [
    {
      id: uuid(610),
      sourceObjectId: uuid(10),
      name: "R1",
      reactionType: "ARRHENIUS",
      reactants: [{ speciesId: uuid(601), coefficient: 1 }],
      products: [],
      arrhenius: { a: 1.0e-12, c: -1300 },
    },
  ],
  phases: [
    {
      id: uuid(630),
      sourceObjectId: uuid(30),
      name: "gas_old",
      description: "Gas phase A",
      speciesIds: [uuid(601)],
    },
  ],
  mechanisms: [
    {
      id: uuid(520),
      sourceObjectId: uuid(20),
      name: "Alpha-v1",
      description: "",
      familyId: uuid(1000),
      speciesIds: [uuid(601), uuid(602), uuid(603)],
      reactionIds: [uuid(610)],
      phaseIds: [uuid(630)],
    },
  ],
};

const frontendFamilyA = apiToFrontendFamily(mockApiFamilyA);

describe("CompareView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(APIGetMethods.getAllFamilies).mockResolvedValue([
      mockApiFamilyA,
      mockApiFamilyB,
      mockApiPrivateFamilyB,
    ]);
    vi.mocked(APIGetMethods.getFamilyVersion).mockResolvedValue(
      mockFrozenVersionAlpha,
    );
  });

  it("fixes Side A to currentFamily, compares across families, filters, searches, and copies share link when both are public", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <CompareView
        currentFamily={frontendFamilyA}
        initialParams={{
          a: { familyId: uuid(1000), mechanismId: uuid(20) },
          b: { familyId: uuid(2000), mechanismId: uuid(120) },
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("compare-summary")).toBeInTheDocument();
    });

    // Side A family is read-only display, not a dropdown
    expect(screen.getByTestId("compare-family-display-a")).toHaveValue(
      "Family Alpha",
    );
    expect(
      screen.queryByTestId("compare-family-select-a"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("compare-family-select-b")).toBeInTheDocument();

    // Swap is disabled when comparing different families
    expect(screen.getByTestId("swap-sides-button")).toBeDisabled();

    // Copy shareable link works when both families are public
    const copyBtn = screen.getByTestId("copy-share-link-button");
    expect(copyBtn).not.toBeDisabled();
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("/editor?"),
      );
      expect(copyBtn).toHaveTextContent("Link copied!");
    });

    // Reaction R1 param diff A: 1.5e-12 -> 2.5e-12 & equation-matched unnamed reaction
    expect(screen.getByText("1.5e-12")).toBeInTheDocument();
    expect(screen.getByText("2.5e-12")).toBeInTheDocument();
    expect(screen.getByText("(R_Alpha_Only)")).toBeInTheDocument();
    expect(screen.getByText("(R_Beta_Only)")).toBeInTheDocument();
    expect(screen.getByText("Matched by equation")).toBeInTheDocument();

    // Test search input & clear button on Reactions tab
    const searchInput = screen.getByTestId("compare-search-input");
    fireEvent.change(searchInput, { target: { value: "NoSuchReactionXYZ" } });
    expect(
      screen.getByText("No reactions match the current filter."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Clear search"));
    expect(screen.getByText("(R_Alpha_Only)")).toBeInTheDocument();

    // Test diff filter dropdown (all options)
    const filterSelect = screen.getByRole("combobox", { name: "Show" });
    const selectFilter = (optionText: string) => {
      fireEvent.mouseDown(filterSelect);
      const listbox = within(screen.getByRole("listbox"));
      fireEvent.click(listbox.getByText(optionText));
    };

    selectFilter("Only in A");
    expect(screen.getByText("(R_Alpha_Only)")).toBeInTheDocument();
    expect(screen.queryByText("(R_Beta_Only)")).not.toBeInTheDocument();

    selectFilter("Only in B");
    expect(screen.getByText("(R_Beta_Only)")).toBeInTheDocument();
    expect(screen.queryByText("(R_Alpha_Only)")).not.toBeInTheDocument();

    selectFilter("Common (modified)");
    expect(screen.getByText("1.5e-12")).toBeInTheDocument();

    selectFilter("Common (identical)");
    expect(screen.getByText("Matched by equation")).toBeInTheDocument();

    selectFilter("Differences only");
    expect(screen.queryByText("Matched by equation")).not.toBeInTheDocument();

    selectFilter("All items");

    // Switch to Species tab and verify rows + search
    fireEvent.click(screen.getByTestId("compare-tab-species"));
    expect(screen.getByTestId("species-diff-row-only-in-a")).toHaveTextContent(
      "OH",
    );
    expect(screen.getByTestId("species-diff-row-only-in-b")).toHaveTextContent(
      "HO2",
    );
    expect(screen.getByText("0.03")).toBeInTheDocument();
    expect(screen.getByText("0.031")).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: "NoSuchSpeciesXYZ" } });
    expect(
      screen.getByText("No species match the current filter."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Clear search"));

    // Switch to Phases tab and verify only-in-A, only-in-B, modified, and search
    fireEvent.click(screen.getByTestId("compare-tab-phases"));
    expect(screen.getByText("aerosol_only_A")).toBeInTheDocument();
    expect(screen.getByText("aqueous_only_B")).toBeInTheDocument();
    expect(screen.getByText("Gas phase A")).toBeInTheDocument();
    expect(screen.getByText("Gas phase B")).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: "NoSuchPhaseXYZ" } });
    expect(
      screen.getByText("No phases match the current filter."),
    ).toBeInTheDocument();
  });

  it("disables the shareable link button when either family is private", async () => {
    render(
      <CompareView
        currentFamily={frontendFamilyA}
        initialParams={{
          a: { familyId: uuid(1000), mechanismId: uuid(20) },
          b: { familyId: uuid(3000), mechanismId: uuid(120) },
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("compare-summary")).toBeInTheDocument();
    });

    expect(screen.getByTestId("copy-share-link-button")).toBeDisabled();
  });

  it("compares a frozen verified version against its live source, marks deleted and removed-from-mechanism objects, and allows swapping within the same family", async () => {
    const onSelectionChange = vi.fn();

    render(
      <CompareView
        currentFamily={frontendFamilyA}
        onSelectionChange={onSelectionChange}
        initialParams={{
          a: {
            familyId: uuid(1000),
            mechanismId: uuid(520),
            versionId: uuid(501),
          },
          b: {
            familyId: uuid(1000),
            mechanismId: uuid(20),
          },
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("compare-summary")).toBeInTheDocument();
    });

    expect(APIGetMethods.getFamilyVersion).toHaveBeenCalledWith(
      uuid(1000),
      uuid(501),
    );
    expect(screen.queryByText("Frozen Snapshot")).not.toBeInTheDocument();

    // Reaction A param changed from 1e-12 to 1.5e-12
    expect(screen.getByText("1e-12")).toBeInTheDocument();
    expect(screen.getByText("1.5e-12")).toBeInTheDocument();

    // Species tab shows renamed O3_old -> O3 (Source link), DELETED_SP (No longer exists), KEPT_IN_FAM (Removed from mechanism)
    fireEvent.click(screen.getByTestId("compare-tab-species"));
    expect(screen.getByText("DELETED_SP")).toBeInTheDocument();
    expect(screen.getByTestId("source-deleted-chip")).toHaveTextContent(
      "No longer exists",
    );
    expect(screen.getByText("Removed from mechanism")).toBeInTheDocument();
    expect(screen.getByText("Source link (renamed)")).toBeInTheDocument();

    // Phases tab shows renamed gas_old -> gas
    fireEvent.click(screen.getByTestId("compare-tab-phases"));
    expect(screen.getByText("gas_old → gas")).toBeInTheDocument();

    // Swap sides is enabled within the same family
    const swapBtn = screen.getByTestId("swap-sides-button");
    expect(swapBtn).not.toBeDisabled();
    fireEvent.click(swapBtn);
    expect(onSelectionChange).toHaveBeenCalled();
  });

  it("applies default selections for families with 2+ mechanisms, 1 mechanism + verified version, and handles selector changes & API errors", async () => {
    // 1. Family with 2 mechanisms (defaults to mech 0 vs mech 1)
    const twoMechFam: Family = {
      ...frontendFamilyA,
      mechanisms: [
        frontendFamilyA.mechanisms[0],
        {
          ...frontendFamilyA.mechanisms[0],
          id: uuid(21),
          name: "Mech Alpha 2",
        },
      ],
    };

    const { unmount } = render(<CompareView currentFamily={twoMechFam} />);
    await waitFor(() => {
      expect(screen.getByTestId("compare-summary")).toBeInTheDocument();
    });

    // Change Side B family selector, mechanism selector, and version selector
    const sideBContainer = screen.getByTestId("compare-side-b");
    const sideBFamCombo = within(sideBContainer).getByRole("combobox", {
      name: "Family",
    });
    fireEvent.mouseDown(sideBFamCombo);
    fireEvent.click(
      within(screen.getByRole("listbox")).getByText("Family Beta"),
    );

    const sideBMechCombo = within(sideBContainer).getByRole("combobox", {
      name: "Mechanism",
    });
    fireEvent.mouseDown(sideBMechCombo);
    fireEvent.click(
      within(screen.getByRole("listbox")).getByText(
        "Entire family (all items)",
      ),
    );

    const sideAContainer = screen.getByTestId("compare-side-a");
    const sideAVersionCombo = within(sideAContainer).getByRole("combobox", {
      name: "Version",
    });
    fireEvent.mouseDown(sideAVersionCombo);
    fireEvent.click(within(screen.getByRole("listbox")).getByText(/Alpha-v1/));
    await waitFor(() => {
      expect(APIGetMethods.getFamilyVersion).toHaveBeenCalled();
    });
    unmount();

    // 2. Family with 1 mechanism + verified version (defaults to verified version vs latest)
    const { unmount: unmount2 } = render(
      <CompareView currentFamily={frontendFamilyA} />,
    );
    await waitFor(() => {
      expect(APIGetMethods.getFamilyVersion).toHaveBeenCalledWith(
        uuid(1000),
        uuid(501),
      );
      expect(screen.getByTestId("compare-summary")).toBeInTheDocument();
    });
    unmount2();

    // 3. Family with 1 mechanism and NO verified versions + getAllFamilies failure + getFamilyVersion failure
    const noVerFam: Family = {
      ...frontendFamilyA,
      verifiedVersions: [],
    };
    vi.mocked(APIGetMethods.getAllFamilies).mockRejectedValueOnce(
      new Error("Network error"),
    );
    vi.mocked(APIGetMethods.getFamily).mockResolvedValueOnce(mockApiFamilyB);

    const { unmount: unmount3 } = render(
      <CompareView
        currentFamily={noVerFam}
        initialParams={{
          a: { familyId: uuid(1000), mechanismId: uuid(20) },
          b: { familyId: uuid(2000), mechanismId: uuid(120) },
        }}
      />,
    );
    await waitFor(() => {
      expect(APIGetMethods.getFamily).toHaveBeenCalledWith(uuid(2000));
      expect(screen.getByTestId("compare-summary")).toBeInTheDocument();
    });
    unmount3();

    // 4. Snapshot fetch failure shows error alert
    vi.mocked(APIGetMethods.getFamilyVersion).mockRejectedValueOnce(
      new Error("Snapshot missing"),
    );
    render(
      <CompareView
        currentFamily={frontendFamilyA}
        initialParams={{
          a: {
            familyId: uuid(1000),
            mechanismId: uuid(520),
            versionId: uuid(501),
          },
          b: { familyId: uuid(1000), mechanismId: uuid(20) },
        }}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByText(
          "Failed to load one of the selected verified version snapshots.",
        ),
      ).toBeInTheDocument();
    });
  });

  it("VerifiedVersionsList renders a Compare button and invokes onCompareVersion or navigates when clicked", () => {
    const onCompareVersion = vi.fn();
    const mech: Mechanism = {
      id: uuid(20),
      name: "Mech Alpha",
      description: "",
      familyId: uuid(1000),
      speciesIds: [],
      reactionIds: [],
      phaseIds: [],
    };
    const fam: Family = {
      id: uuid(1000),
      name: "Family Alpha",
      description: "",
      isPublic: true,
      owner: null,
      species: [],
      reactions: [],
      phases: [],
      mechanisms: [mech],
      verifiedVersions: mockApiFamilyA.verifiedVersions,
    };

    const { rerender } = render(
      <AuthProvider>
        <VerifiedVersionsList
          family={fam}
          mechanism={mech}
          onCompareVersion={onCompareVersion}
        />
      </AuthProvider>,
    );

    const compareBtn = screen.getByTestId(`compare-version-${uuid(500)}`);
    expect(compareBtn).toHaveTextContent("Compare");
    fireEvent.click(compareBtn);
    expect(onCompareVersion).toHaveBeenCalledWith(
      mockApiFamilyA.verifiedVersions![0],
    );

    // Without onCompareVersion callback, falls back to window.location.assign
    const assignMock = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, assign: assignMock },
      writable: true,
    });
    rerender(
      <AuthProvider>
        <VerifiedVersionsList family={fam} mechanism={mech} />
      </AuthProvider>,
    );
    fireEvent.click(screen.getByTestId(`compare-version-${uuid(500)}`));
    expect(assignMock).toHaveBeenCalledWith(
      expect.stringContaining(`id=${uuid(1000)}&tab=compare`),
    );
  });
});
