import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  exportCSV,
  exportCSVArray,
  importCSV,
  importCSVArray,
  processCSVType,
  StrType,
  TypeMap,
} from "../src/helpers/importExportHelpers";

function mockFileInputWithText(csvText: string, shouldReject = false) {
  const originalCreateElement = document.createElement.bind(document);
  return vi
    .spyOn(document, "createElement")
    .mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName.toLowerCase() === "input") {
        const input = el as HTMLInputElement;
        vi.spyOn(input, "click").mockImplementation(() => {
          const fakeFile = {
            text: shouldReject
              ? () => Promise.reject(new Error("Read failed"))
              : () => Promise.resolve(csvText),
          } as unknown as File;
          Object.defineProperty(input, "files", {
            value: [fakeFile],
            configurable: true,
          });
          input.dispatchEvent(new Event("change"));
        });
      }
      return el;
    });
}

describe("importExportHelpers", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:mock-url");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  describe("processCSVType", () => {
    it("returns undefined for empty string when undefined is allowed", () => {
      const result = processCSVType(
        "",
        new Set<StrType>(["number", "undefined"]),
      );
      expect(result).toBeUndefined();
    });

    it("returns raw string when string type is allowed", () => {
      expect(processCSVType("O3", new Set<StrType>(["string"]))).toBe("O3");
      expect(
        processCSVType("123", new Set<StrType>(["string", "number"])),
      ).toBe("123");
    });

    it("parses JSON values for number, boolean, and object types", () => {
      expect(processCSVType("42.5", new Set<StrType>(["number"]))).toBe(42.5);
      expect(processCSVType("true", new Set<StrType>(["boolean"]))).toBe(true);
      expect(processCSVType("false", new Set<StrType>(["boolean"]))).toBe(
        false,
      );
      expect(processCSVType('{"a":1}', new Set<StrType>(["object"]))).toEqual({
        a: 1,
      });
    });

    it("throws on invalid JSON when string is not allowed", () => {
      expect(() =>
        processCSVType("not-a-number", new Set<StrType>(["number"])),
      ).toThrow(/is not of type/);
    });

    it("throws when parsed value does not match allowed types", () => {
      expect(() =>
        processCSVType("123", new Set<StrType>(["boolean"])),
      ).toThrow(/is not of type/);
      expect(() =>
        processCSVType("true", new Set<StrType>(["number"])),
      ).toThrow(/is not of type/);
    });
  });

  describe("exportCSVArray", () => {
    it("creates a properly escaped CSV Blob, triggers download, and revokes the URL", async () => {
      let capturedBlob: Blob | undefined;
      const createObjectURLSpy = vi
        .spyOn(URL, "createObjectURL")
        .mockImplementation((obj: Blob | MediaSource) => {
          capturedBlob = obj as Blob;
          return "blob:mock-url";
        });
      const revokeObjectURLSpy = vi
        .spyOn(URL, "revokeObjectURL")
        .mockImplementation(() => {});

      const originalCreateElement = document.createElement.bind(document);
      let capturedLink: HTMLAnchorElement | undefined;
      const clickSpy = vi.fn();
      vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
        const el = originalCreateElement(tag);
        if (tag.toLowerCase() === "a") {
          capturedLink = el as HTMLAnchorElement;
          vi.spyOn(capturedLink, "click").mockImplementation(clickSpy);
        }
        return el;
      });

      exportCSVArray(
        [
          ["name", "desc"],
          ["O3", 'ozone "gas"'],
        ],
        "species_export",
      );

      expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(capturedBlob).toBeInstanceOf(Blob);
      expect(capturedBlob?.type).toBe("text/csv");

      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(capturedBlob!);
      });
      expect(text).toBe('"name","desc"\n"O3","ozone ""gas"""');

      expect(capturedLink?.href).toContain("blob:mock-url");
      expect(capturedLink?.download).toBe("species_export.csv");
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURLSpy).toHaveBeenCalledWith("blob:mock-url");
    });

    it("defaults filename to download.csv", () => {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:default");
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const originalCreateElement = document.createElement.bind(document);
      let capturedLink: HTMLAnchorElement | undefined;
      vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
        const el = originalCreateElement(tag);
        if (tag.toLowerCase() === "a") {
          capturedLink = el as HTMLAnchorElement;
          vi.spyOn(capturedLink, "click").mockImplementation(() => {});
        }
        return el;
      });

      exportCSVArray([["a"]]);
      expect(capturedLink?.download).toBe("download.csv");
    });
  });

  describe("importCSVArray", () => {
    it("parses quoted fields, escaped quotes, commas, and CRLF line endings", async () => {
      mockFileInputWithText(
        'name,description,weight\r\n"O3","ozone, ""gas""",0.048\nNO,nitric oxide,0.030\n',
      );

      const rows = await importCSVArray();
      expect(rows).toEqual([
        ["name", "description", "weight"],
        ["O3", 'ozone, "gas"', "0.048"],
        ["NO", "nitric oxide", "0.030"],
      ]);
    });

    it("rejects when reading the file fails", async () => {
      mockFileInputWithText("", true);
      await expect(importCSVArray()).rejects.toThrow("Read failed");
    });
  });

  describe("TypeMap, importCSV, and exportCSV", () => {
    interface SampleRow {
      name: string;
      weight: number | undefined;
      isThirdBody: boolean | undefined;
      [key: string]: string | number | boolean | object | null | undefined;
    }

    const baseTypeMap = () =>
      new TypeMap<SampleRow>({
        name: ["string"],
        weight: ["number", "undefined"],
        isThirdBody: ["boolean", "undefined"],
      });

    it("imports valid CSV rows and omits undefined optional fields", async () => {
      mockFileInputWithText(
        "name,weight,isThirdBody\nO3,0.048,false\nM,,true\n",
      );

      const result = await importCSV(baseTypeMap());
      expect(result).toEqual([
        { name: "O3", weight: 0.048, isThirdBody: false },
        { name: "M", isThirdBody: true },
      ]);
    });

    it("allows omitting optional headers from the CSV", async () => {
      mockFileInputWithText("name\nO3\nNO\n");

      const result = await importCSV(baseTypeMap());
      expect(result).toEqual([{ name: "O3" }, { name: "NO" }]);
    });

    it("throws when a required header is missing", async () => {
      mockFileInputWithText("weight\n0.048\n");

      await expect(importCSV(baseTypeMap())).rejects.toThrow(
        "not enough headers",
      );
    });

    it("throws on unknown or duplicated headers", async () => {
      mockFileInputWithText("name,unknownCol\nO3,1\n");
      await expect(importCSV(baseTypeMap())).rejects.toThrow(
        /is duplicated or is not in the remaining/,
      );

      mockFileInputWithText("name,name\nO3,NO\n");
      await expect(importCSV(baseTypeMap())).rejects.toThrow(
        /is duplicated or is not in the remaining/,
      );
    });

    it("throws when a data row has a different column count than headers", async () => {
      mockFileInputWithText("name,weight\nO3,0.048,extra\n");
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      await expect(importCSV(baseTypeMap())).rejects.toThrow(
        "column length does not match headers",
      );
      expect(logSpy).toHaveBeenCalled();
    });

    it("supports custom setConv imp and exp converters with extra arguments", async () => {
      const converted = baseTypeMap().setConv(
        (rows, prefix: string) =>
          rows.map((r) => `${prefix}:${r.name}:${r.weight ?? "none"}`),
        (items: string[], multiplier: number) =>
          items.map((item) => {
            const [, name, weight] = item.split(":");
            return {
              name,
              weight:
                weight === "none" ? undefined : Number(weight) * multiplier,
              isThirdBody: false,
            };
          }),
      );

      mockFileInputWithText("name,weight\nO3,0.048\nM,\n");
      const imported = await importCSV(converted, "SP");
      expect(imported).toEqual(["SP:O3:0.048", "SP:M:none"]);

      let capturedBlob: Blob | undefined;
      vi.spyOn(URL, "createObjectURL").mockImplementation((obj) => {
        capturedBlob = obj as Blob;
        return "blob:conv";
      });
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
        const el = originalCreateElement(tag);
        if (tag.toLowerCase() === "a") {
          vi.spyOn(el as HTMLAnchorElement, "click").mockImplementation(
            () => {},
          );
        }
        return el;
      });

      exportCSV(converted, imported, "converted_out", 10);

      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(capturedBlob!);
      });
      expect(text).toBe(
        '"name","weight","isThirdBody"\n"O3","0.48","false"\n"M","","false"',
      );
    });

    it("exports plain TypeMap data without custom converters", async () => {
      let capturedBlob: Blob | undefined;
      vi.spyOn(URL, "createObjectURL").mockImplementation((obj) => {
        capturedBlob = obj as Blob;
        return "blob:plain";
      });
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
        const el = originalCreateElement(tag);
        if (tag.toLowerCase() === "a") {
          vi.spyOn(el as HTMLAnchorElement, "click").mockImplementation(
            () => {},
          );
        }
        return el;
      });

      exportCSV(baseTypeMap(), [
        { name: "O3", weight: 0.048, isThirdBody: false },
        { name: "M", isThirdBody: true },
      ]);

      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(capturedBlob!);
      });
      expect(text).toBe(
        '"name","weight","isThirdBody"\n"O3","0.048","false"\n"M","","true"',
      );
    });
  });
});
