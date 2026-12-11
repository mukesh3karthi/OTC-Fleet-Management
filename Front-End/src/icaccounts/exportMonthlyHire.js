
import { roundICAccountsMoney } from "./icAccountsData.js";

export async function exportMonthlyHire(rows, month) {
  const { default: ExcelJS } = await import("exceljs");

  const workbook = new ExcelJS.Workbook();

  const [year, mm] = month.split("-").map(Number);

  const label = new Date(year, mm - 1, 1)
    .toLocaleString("en-GB", {
      month: "short",
      year: "numeric",
    })
    .toUpperCase();

  const sheet = workbook.addWorksheet(label.replace(" ", "-"), {
    views: [
      {
        state: "frozen",
        xSplit: 5,
        ySplit: 3,
      },
    ],
  });

  // ======================================================
  // COLUMN WIDTHS
  // ======================================================

  const widths = [
    8, 25, 20, 20, 16, 17, 32, 19, 19, 22, 20, 20,
    22, 14, 22, 15, 15, 22, 48, 22, 18, 14, 16,
  ];

  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });

  // ======================================================
  // REPORT TITLE
  // ======================================================

  sheet.mergeCells("A1:W1");

  sheet.getCell("A1").value =
    `IC- MONTHLY HIRE REPORT - ${label}`;

  // ======================================================
  // MAIN HEADERS
  // ======================================================

  const headers = {
    A: "S.NO",
    B: "NAME OF THE VENDOR",
    C: "VEHICLENO",
    D: "TYPES OF VEHICLE",
    E: "BASIC HIRE",
    F: "DIESEL SCOPE",
    G: "CUSTOMER-SITE NAME",
    H: "VEHICLE WORKED DATE ON",
    J: "NO OF WORKED DAY'S",
    K: "DEDUCTION AMOUNT",
    M: `HIRE AMT MONTH OF ${label}`,
    N: "HAMALI",
    O: "Gross payable HIRE (-) HAMALI",
    P: "GST",
    Q: "TDS",
    R: "NET PAYABLE TO BAL HIRE",
    S: "REMARKS",
    T: "Invoice status (HARD COPY)",
    V: "EXTRA KM",
  };

  for (const [c, v] of Object.entries(headers)) {
    sheet.getCell(c + "2").value = v;
  }

  // ======================================================
  // MERGE VERTICAL HEADERS
  // ======================================================

  for (const c of [
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "J",
    "M",
    "N",
    "O",
    "P",
    "Q",
    "R",
    "S",
  ]) {
    sheet.mergeCells(`${c}2:${c}3`);
  }

  // ======================================================
  // GROUPED HEADERS
  // ======================================================

  for (const [a, b, x, y] of [
    ["H", "I", "FROM", "TO"],
    ["K", "L", "BREAKDOWN", "OTHER DEBITS"],
    ["T", "U", "INV NO/DATE", "STATUS"],
    ["V", "W", "KMS", "AMOUNT"],
  ]) {
    sheet.mergeCells(`${a}2:${b}2`);

    sheet.getCell(a + "3").value = x;
    sheet.getCell(b + "3").value = y;
  }

  // ======================================================
  // COMMON STYLES
  // ======================================================

  const fill = (argb) => ({
    type: "pattern",
    pattern: "solid",
    fgColor: { argb },
  });

  const border = Object.fromEntries(
    ["top", "bottom", "left", "right"].map((k) => [
      k,
      {
        style: "thin",
        color: { argb: "FF000000" },
      },
    ]),
  );

  // ======================================================
  // NUMBER FORMAT HELPER
  // ======================================================

  const num = (v) =>
    Number.isFinite(Number(v)) ? Number(v) : 0;

  // ======================================================
  // MANUALLY SAVED FROM / TO DATE HELPER
  // Supports YYYY-MM-DD and ISO date strings.
  // Prevents timezone-related date shifts.
  // Empty or invalid dates remain blank.
  // ======================================================

  const date = (v) => {
    if (!v) return null;

    let value;

    if (v instanceof Date) {
      if (Number.isNaN(v.getTime())) return null;

      value = v.toISOString().slice(0, 10);
    } else {
      value = String(v).trim().slice(0, 10);
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return null;
    }

    const d = new Date(`${value}T00:00:00.000Z`);

    if (
      Number.isNaN(d.getTime()) ||
      d.toISOString().slice(0, 10) !== value
    ) {
      return null;
    }

    return d;
  };

  // ======================================================
  // SORT VEHICLES BY VENDOR AND VEHICLE NUMBER
  // ======================================================

  const sorted = [...rows].sort(
    (a, b) =>
      String(a.vendor || "").localeCompare(
        String(b.vendor || ""),
      ) ||
      String(a.vehicle || "").localeCompare(
        String(b.vehicle || ""),
      ),
  );

  // ======================================================
  // ADD MONTHLY ENTRY DATA
  // ======================================================

  sorted.forEach((r, i) => {
    const other = [
      "debitNote",
      "recoveries",
      "penalties",
      "otherDed",
      "diesel",
      "induction",
    ].reduce((s, k) => s + num(r[k]), 0);

    // Export saved calculations; breakdown is informational.
    if (r.workingDays != null && (!Number.isInteger(r.workingDays) || r.workingDays < 0 || r.workingDays > r.onHire)) {
      throw new Error("Correct Working Days for " + (r.vehicle || "vehicle") + " before exporting.");
    }
    // Dates received from saved MongoDB monthly entries.
    const workedFrom = date(r.workedFrom);
    const workedTo = date(r.workedTo);

    sheet.addRow([
      // A - Serial number
      i + 1,

      // B - Vendor
      r.vendor,

      // C - Vehicle number
      r.vehicle,

      // D - Vehicle type
      r.type,

      // E - Basic hire
      num(r.basic),

      // F - Diesel scope from Intercarting
      r.dieselScope ?? null,

      // G - Customer and site
      [r.customer, r.site].filter(Boolean).join("-"),

      // H - Manually saved FROM date
      workedFrom,

      // I - Manually saved TO date
      workedTo,

      // J - Working days
      r.workingDays ?? null,

      // K - Breakdown amount
      num(r.bdAmount),

      // L - Other debits
      other,

      // M - Revised hire
      num(r.hire),

      // N - Hamali
      num(r.hamali),

      // O - Gross payable
      num(r.gross),

      // P - GST
      num(r.gst),

      // Q - TDS
      num(r.tds),

      // R - Net payable
      num(r.net),

      // S - Remarks
      r.remarks || "",

      // T - Invoice number and date
      r.invoiceNoDate ?? null,

      // U - Invoice status
      r.invoiceStatus ?? null,

      // V - Extra KM
      r.extraKm ?? null,

      // W - Extra KM amount
      r.extraKmAmount ?? null,
    ]);

    const row = sheet.getRow(i + 4);

    row.height = 30;
    row.getCell(11).note = "Informational breakdown amount; already excluded from revised hire, never deducted again.";
    row.getCell(13).note = "Monthly hire / billing cycle days \u00d7 working days. Billing cycle days: " + (r.billingDays || new Date(Date.UTC(year, mm, 0)).getUTCDate());
    row.getCell(12).note = `Diesel: ${num(r.diesel)}; Induction: ${num(r.induction)}; Other Debits / historical: ${other-num(r.diesel)-num(r.induction)}`;

    // Display manually saved dates as Excel dates.
    row.getCell(8).numFmt = "dd mmmm yyyy";
    row.getCell(9).numFmt = "dd mmmm yyyy";

    // Keep adjustments visible without changing layout.
    if (num(r.additional) && Math.abs(num(r.gross) - (num(r.hire) + num(r.additional) - num(r.hamali))) < 0.005) {
      row.getCell(15).note =
        `Gross includes additional amount: ${r.additional}`;
    }

    if (r.pending) {
      row.getCell(10).note =
        "Working days pending; payable is zero.";
    }
  });

  // ======================================================
  // APPLY REPORT DESIGN
  // ======================================================

  const last = 3 + sorted.length;

  for (let i = 1; i <= last; i++) {
    for (let j = 1; j <= 23; j++) {
      const c = sheet.getCell(i, j);

      // Cell borders
      c.border = border;

      // Font
      c.font = {
        name: "Arial",
        size: i <= 3 ? 11 : 10,
        bold: i <= 3 || [3, 5, 13, 15].includes(j),
        color: {
          argb:
            j === 13 && i > 1
              ? "FFFF0000"
              : "FF000000",
        },
      };

      // Cell alignment
      c.alignment = {
        vertical: "middle",

        horizontal:
          i <= 3
            ? "center"
            : [1, 8, 9, 10].includes(j)
              ? "center"
              : [
                    5, 11, 12, 13, 14, 15,
                    16, 17, 18, 22, 23,
                  ].includes(j)
                ? "right"
                : "left",

        wrapText: true,
      };

      // Existing report background colours
      c.fill = fill(
        i === 1
          ? "FFFFFF00"
          : i <= 3
            ? "FFC9FAFF"
            : j === 3
              ? c.value
                ? "FF99FF99"
                : "FFFFC7CE"
              : j === 4
                ? "FFC5C5C5"
                : j === 8 || j === 9
                  ? "FF9DB6DF"
                  : j === 10 &&
                      c.value != null &&
                      c.value <
                        new Date(year, mm, 0).getDate()
                    ? "FFFFFF00"
                    : j === 15
                      ? "FFDCEAF7"
                      : "FFFFFFFF",
      );

      // Financial amount format
      if (
        i > 3 &&
        [
          5, 11, 12, 13, 14,
          15, 16, 17, 18, 23,
        ].includes(j)
      ) {
        if (typeof c.value === "number") c.value = roundICAccountsMoney(c.value);
        c.numFmt =
          '[$-en-IN]#,##0;[Red](#,##0);"-"';
      }

      // Whole-rupee TDS for new calculations; retain historical decimal amounts.
      if (i > 3 && j === 17 && Number.isInteger(Number(c.value))) {
        c.numFmt = '[$-en-IN]#,##0;[Red](#,##0);"-"';
      }

      // FROM and TO date format
      if (i > 3 && [8, 9].includes(j)) {
        c.numFmt = "dd mmmm yyyy";
      }
    }
  }

  // ======================================================
  // HEADER HEIGHTS
  // ======================================================

  sheet.getRow(1).height = 32;
  sheet.getRow(2).height = 45;
  sheet.getRow(3).height = 18;

  // ======================================================
  // AUTO FILTER
  // ======================================================

  if (sorted.length) {
    sheet.autoFilter = {
      from: "A3",
      to: `W${last}`,
    };
  }

  // ======================================================
  // GENERATE EXCEL FILE
  // ======================================================

  const buffer = await workbook.xlsx.writeBuffer();

  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );

  // ======================================================
  // DOWNLOAD REPORT
  // ======================================================

  const a = document.createElement("a");

  a.href = url;
  a.download = `IC-Monthly-Hire-${month}.xlsx`;

  document.body.appendChild(a);

  a.click();
  a.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
