import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  OtherPropertiesModal,
  OtherPropertiesModalProps,
} from "../src/components/modals/OtherPropertiesModal";

function renderModal(overrides: Partial<OtherPropertiesModalProps> = {}) {
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  render(
    <OtherPropertiesModal
      open={true}
      onClose={onClose}
      onSubmit={onSubmit}
      {...overrides}
    />,
  );
  return { onClose, onSubmit };
}

describe("OtherPropertiesModal", () => {
  it("renders empty state when no properties are provided", () => {
    renderModal({ properties: {} });
    expect(screen.getByText("Other Properties")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
  });

  it("renders all supported property types and submits edited values", () => {
    const { onClose, onSubmit } = renderModal({
      properties: {
        label: "ozone",
        count: 42,
        active: true,
        empty: null,
        nested: { a: [1, 2] },
      },
    });

    // Keys and values render
    expect(screen.getByDisplayValue("label")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ozone")).toBeInTheDocument();
    expect(screen.getByDisplayValue("42")).toBeInTheDocument();
    expect(screen.getAllByDisplayValue("null").length).toBeGreaterThanOrEqual(
      1,
    );

    // Update string value
    fireEvent.change(screen.getByDisplayValue("ozone"), {
      target: { value: "O3 gas" },
    });

    // Update number value
    fireEvent.change(screen.getByDisplayValue("42"), {
      target: { value: "1.5e-3" },
    });

    // Toggle boolean from true to false
    const trueSelect = screen.getByRole("combobox", { name: "Value" });
    fireEvent.mouseDown(trueSelect);
    fireEvent.click(within(screen.getByRole("listbox")).getByText("false"));

    // Delete the null property
    fireEvent.click(screen.getByLabelText("Remove Other Property empty"));
    expect(screen.queryByDisplayValue("empty")).not.toBeInTheDocument();

    // Save
    fireEvent.click(screen.getByTestId("save-other-properties"));

    expect(onSubmit).toHaveBeenCalledWith({
      label: "O3 gas",
      count: 0.0015,
      active: false,
      nested: { a: [1, 2] },
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("adds rows, switches value types, and validates empty keys, duplicate keys, numbers, and JSON", () => {
    const { onSubmit, onClose } = renderModal({ properties: {} });

    // Add first row and try to save with empty key
    fireEvent.click(screen.getByLabelText("Add Other Property"));
    fireEvent.click(screen.getByTestId("save-other-properties"));
    expect(screen.getByText("Enter a key")).toBeInTheDocument();
    expect(
      screen.getByText("Correct the highlighted properties to go on"),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    // Also blocks switching to Edit JSON tab when rows have errors
    fireEvent.click(screen.getByRole("tab", { name: "Edit JSON" }));
    expect(screen.getByText("Enter a key")).toBeInTheDocument();

    // Fill key and switch type through Number -> Boolean -> Null -> Object / Array
    const keyInput = screen.getByLabelText("Key");
    fireEvent.change(keyInput, { target: { value: "param" } });

    const typeCombo = screen.getByRole("combobox", { name: "Type" });
    const pickType = (label: string) => {
      fireEvent.mouseDown(typeCombo);
      fireEvent.click(within(screen.getByRole("listbox")).getByText(label));
    };

    // Switch to Number with invalid text -> shows validation error
    pickType("Number");
    expect(screen.getByText("Enter a number")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Value"), {
      target: { value: "abc" },
    });
    expect(screen.getByText("Enter a number")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Value"), {
      target: { value: "12.5" },
    });
    expect(screen.queryByText("Enter a number")).not.toBeInTheDocument();

    // Switch to Boolean, then Null, then Object / Array
    pickType("Boolean");
    pickType("Null");
    pickType("Object / Array");

    // Enter invalid JSON then valid array JSON
    const jsonValInput = screen.getByLabelText("Value");
    fireEvent.change(jsonValInput, { target: { value: "123" } });
    expect(
      screen.getByText("Enter a valid JSON object or array"),
    ).toBeInTheDocument();
    fireEvent.change(jsonValInput, { target: { value: "[1, 2, 3]" } });
    expect(
      screen.queryByText("Enter a valid JSON object or array"),
    ).not.toBeInTheDocument();

    // Add duplicate key row -> shows duplicate key error
    fireEvent.click(screen.getByLabelText("Add Other Property"));
    const keyInputs = screen.getAllByLabelText("Key");
    fireEvent.change(keyInputs[1], { target: { value: "param" } });
    expect(screen.getAllByText("Key is used twice")).toHaveLength(2);

    // Fix duplicate key and save
    fireEvent.change(keyInputs[1], { target: { value: "second" } });
    fireEvent.click(screen.getByTestId("save-other-properties"));
    expect(onSubmit).toHaveBeenCalledWith({
      param: [1, 2, 3],
      second: "",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("filters properties by search query (key, __key, value, null) and clears search", () => {
    renderModal({
      properties: {
        alpha: "first",
        beta: null,
        gamma: 99,
      },
    });

    const searchInput = screen.getByLabelText("Search");

    // Search with leading __
    fireEvent.change(searchInput, { target: { value: "__alpha" } });
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();
    expect(screen.getByDisplayValue("alpha")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("gamma")).not.toBeInTheDocument();

    // Search for "null" matches null-typed row
    fireEvent.change(searchInput, { target: { value: "null" } });
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();
    expect(screen.getByDisplayValue("beta")).toBeInTheDocument();

    // Search with no matches
    fireEvent.change(searchInput, { target: { value: "nonexistent" } });
    expect(
      screen.getByText("No properties match the search"),
    ).toBeInTheDocument();

    // Clear search
    fireEvent.click(screen.getByLabelText("Clear Search"));
    expect(screen.getByDisplayValue("alpha")).toBeInTheDocument();
    expect(screen.getByDisplayValue("beta")).toBeInTheDocument();
    expect(screen.getByDisplayValue("gamma")).toBeInTheDocument();
  });

  it("syncs between Key/Value, Edit JSON, and View JSON tabs and validates JSON errors", () => {
    const { onSubmit, onClose } = renderModal({
      properties: { foo: "bar" },
      tabs: ["kv", "edit", "view"],
    });

    // Switch to Edit JSON -> shows __foo
    fireEvent.click(screen.getByRole("tab", { name: "Edit JSON" }));
    const jsonBox = screen.getByLabelText("Other properties");
    expect((jsonBox as HTMLTextAreaElement).value).toContain('"__foo": "bar"');

    // Invalid JSON syntax
    fireEvent.change(jsonBox, { target: { value: "{bad json" } });
    expect(screen.getByText(/Invalid JSON:/)).toBeInTheDocument();

    // Switching to View JSON while invalid shows warning alert
    fireEvent.click(screen.getByRole("tab", { name: "View JSON" }));
    expect(
      screen.getByText(
        "The JSON in the Edit tab is not valid, so it shows as typed.",
      ),
    ).toBeInTheDocument();

    // Trying to switch to Key/Value or save redirects back to Edit JSON tab
    fireEvent.click(screen.getByRole("tab", { name: "Key/Value" }));
    expect(screen.getByText(/Invalid JSON:/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("save-other-properties"));
    expect(onSubmit).not.toHaveBeenCalled();

    // Non-object top level
    fireEvent.change(screen.getByLabelText("Other properties"), {
      target: { value: "[1, 2, 3]" },
    });
    expect(
      screen.getByText(
        'The top level must be a JSON object, for example {"__key": 1}.',
      ),
    ).toBeInTheDocument();

    // Empty key
    fireEvent.change(screen.getByLabelText("Other properties"), {
      target: { value: '{"__": 1}' },
    });
    expect(screen.getByText("A key must not be empty.")).toBeInTheDocument();

    // Duplicate key with and without __
    fireEvent.change(screen.getByLabelText("Other properties"), {
      target: { value: '{"__dup": 1, "dup": 2}' },
    });
    expect(
      screen.getByText('The key "dup" is used with and without the __.'),
    ).toBeInTheDocument();

    // Blank text means empty properties
    fireEvent.change(screen.getByLabelText("Other properties"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Key/Value" }));
    expect(screen.getByText("None")).toBeInTheDocument();

    // Edit JSON with mixed prefixed and unprefixed keys and save
    fireEvent.click(screen.getByRole("tab", { name: "Edit JSON" }));
    fireEvent.change(screen.getByLabelText("Other properties"), {
      target: { value: '{"__a": 1, "b": true}' },
    });
    fireEvent.click(screen.getByTestId("save-other-properties"));
    expect(onSubmit).toHaveBeenCalledWith({ a: 1, b: true });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("supports read-only mode and single-tab configuration without tab bar", () => {
    const { onClose } = renderModal({
      properties: { flag: true, count: 5, empty: null },
      readOnly: true,
      tabs: ["kv", "edit", "view"], // "edit" must be filtered out in readOnly
    });

    expect(
      screen.queryByRole("tab", { name: "Edit JSON" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Key/Value" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "View JSON" })).toBeInTheDocument();
    expect(
      screen.queryByTestId("save-other-properties"),
    ).not.toBeInTheDocument();

    // Switch to View JSON in read-only mode
    fireEvent.click(screen.getByRole("tab", { name: "View JSON" }));
    expect(
      (screen.getByLabelText("Other properties") as HTMLTextAreaElement).value,
    ).toContain('"__flag": true');

    // Close button calls onClose
    fireEvent.click(screen.getByLabelText("Close Other Properties"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("imports valid JSON files and displays errors for empty, invalid, or unreadable files", async () => {
    const { onSubmit } = renderModal({ properties: {} });
    const fileInput = screen.getByTestId(
      "import-other-properties-input",
    ) as HTMLInputElement;

    // 1. Valid JSON file
    const validFile = new File(
      ['{"__source": "NOAA", "year": 2026}'],
      "ok.json",
      {
        type: "application/json",
      },
    );
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getByDisplayValue("source")).toBeInTheDocument();
      expect(screen.getByDisplayValue("NOAA")).toBeInTheDocument();
      expect(screen.getByDisplayValue("2026")).toBeInTheDocument();
    });

    // 2. Empty file -> error alert
    const emptyFile = new File(["   "], "empty.json", {
      type: "application/json",
    });
    fireEvent.change(fileInput, { target: { files: [emptyFile] } });

    await waitFor(() => {
      expect(
        screen.getByText("empty.json: The file is empty."),
      ).toBeInTheDocument();
    });

    // 3. Invalid JSON file -> error alert
    const badFile = new File(["{oops"], "bad.json", {
      type: "application/json",
    });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByText(/bad\.json: Invalid JSON:/)).toBeInTheDocument();
    });

    // Dismiss error alert and save the previously imported valid properties
    fireEvent.click(screen.getByLabelText("Close"));
    expect(screen.queryByText(/bad\.json:/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("save-other-properties"));
    expect(onSubmit).toHaveBeenCalledWith({ source: "NOAA", year: 2026 });
  });
});
