import React from "react";
import { it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { csv, Pager } from "../src/admin/shared";
import { combinations, parseCSV } from "../src/admin/ProductTools";
import { MemoryRouter } from "react-router-dom";
import { Admin } from "../src/admin/Admin";
afterEach(cleanup);
it("generates the cartesian product without repeated axes", () => {
  expect(combinations("Size: S, L\nColor: Black, White")).toEqual([
    "Size: S / Color: Black",
    "Size: S / Color: White",
    "Size: L / Color: Black",
    "Size: L / Color: White",
  ]);
  expect(() => combinations("A: 1,1")).toThrow();
  expect(() => combinations("A: 1\na: 2")).toThrow();
});
it("neutralizes formula prefixes and quotes embedded commas", () => {
  const rows = parseCSV(
    csv([{ label: " x, y", value: "   =1+2", sku: "@SUM()", qty: 2 }]),
  );
  expect(rows[0]).toEqual({
    label: " x, y",
    value: "'   =1+2",
    sku: "'@SUM()",
    qty: "2",
  });
});
it("rejects malformed CSV", () =>
  expect(() => parseCSV("name,sku\nmissing")).toThrow());
it("stops paging after the final row", () => {
  const set = vi.fn();
  render(<Pager page={1} set={set} total={21} />);
  fireEvent.click(screen.getByLabelText("Next"));
  expect(set).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Previous"));
  expect(set).toHaveBeenCalledWith(0);
});
it("supports keyboard search and dark mode", () => {
  render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      initialEntries={["/admin"]}
    >
      <Admin user={{ email: "admin@example.invalid" }} />
    </MemoryRouter>,
  );
  fireEvent.keyDown(window, { ctrlKey: true, key: "k" });
  expect(document.activeElement).toBe(screen.getByLabelText("Global search"));
  fireEvent.click(screen.getByLabelText("Switch theme"));
  expect(localStorage.getItem("cm.theme")).toBe("dark");
});
