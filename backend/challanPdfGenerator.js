const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

function generateChallanPDF(challan, filePath) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        layout: "landscape", // 841.89 x 595.28 pt
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });

      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      const pageW = 841.89;
      const margin = 15;
      const gap = 20;                                   // dono copies ke bich ka gap
      const copyW = (pageW - margin * 2 - gap) / 2;     // ~395.9
      const copyH = 565;                                // page height 595 - margins
      const topY = 15;

      const blue = "#174A7E";
      const teal = "#159B9A";
      const lightBlue = "#EAF4FA";
      const text = "#222222";
      const border = "#174A7E";

      const safe = (v) =>
        v === undefined || v === null || v === "" ? "—" : String(v);

      const formatDate = (value) => {
        if (!value) return "—";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value);
        return new Intl.DateTimeFormat("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Kolkata",
        }).format(date);
      };

      const logoPath = path.join(__dirname, "..", "public", "intense-logo.png");

      let materials = Array.isArray(challan.materials) ? challan.materials : [];
      if (typeof challan.materials === "string") {
        try {
          materials = JSON.parse(challan.materials);
          if (!Array.isArray(materials)) materials = [];
        } catch {
          materials = [];
        }
      }

      function drawChallanCopy(x, copyLabel) {
        const y0 = topY;
        const innerX = x + 10;
        const innerW = copyW - 20;
        const allowedCompanies = [
  "INTENSE TECHNOLOGIES",
  "INTENSE CORPORATION",
  "INTENSE FIRE INDUSTRIES",
];

const selectedCompany = String(
  challan.company_name || challan.company || ""
).trim().toUpperCase();

const companyName = allowedCompanies.includes(selectedCompany)
  ? selectedCompany
  : "INTENSE TECHNOLOGIES";

        // OUTER DOUBLE BORDER
        doc.roundedRect(x, y0, copyW, copyH, 8).lineWidth(1.8).stroke(blue);
        doc.roundedRect(x + 4, y0 + 4, copyW - 8, copyH - 8, 6)
          .lineWidth(0.7)
          .stroke(teal);

        // LOGO
        if (fs.existsSync(logoPath)) {
          doc.image(logoPath, x + 16, y0 + 14, { fit: [50, 50] });
        }

        // COPY LABEL
        doc.font("Helvetica-Bold").fontSize(9).fillColor(blue)
          .text(copyLabel, x + copyW - 130, y0 + 13, {
            width: 116, align: "right", lineBreak: false,
          });

        // TITLE
        doc.font("Helvetica-Bold").fontSize(24).fillColor(blue)
          .text("CHALLAN", x, y0 + 26, {
            width: copyW, align: "center", lineBreak: false,
          });

       doc.font("Helvetica-Bold").fontSize(10).fillColor(teal)
  .text(companyName, x + 5, y0 + 55, {
    width: copyW - 10,
    align: "center",
    lineBreak: false,
  });

        // DATE
        doc.font("Helvetica-Bold").fontSize(9.5).fillColor(text)
          .text(
            "Date: " + formatDate(challan.challan_date || challan.date),
            x + 10, y0 + 70,
            { width: innerW - 4, align: "right", lineBreak: false }
          );

        // TITLE LINE
        doc.moveTo(x + 12, y0 + 88).lineTo(x + copyW - 12, y0 + 88)
          .lineWidth(1.2).stroke(teal);

        // INFO BOXES
        function drawInfoBox(boxY, boxH, title, fields) {
          doc.roundedRect(innerX, boxY, innerW, boxH, 5)
            .lineWidth(0.8).fillAndStroke(lightBlue, border);

          doc.font("Helvetica-Bold").fontSize(9.5).fillColor(blue)
            .text(title, innerX + 8, boxY + 7, { lineBreak: false });

          let fy = boxY + 23;
          fields.forEach(([label, value]) => {
            doc.font("Helvetica-Bold").fontSize(8.5).fillColor(text)
              .text(label + ": ", innerX + 8, fy, {
                continued: true, lineBreak: false,
              });
            doc.font("Helvetica").fontSize(8.5)
              .text(safe(value), {
                width: innerW - 16, height: 11, ellipsis: true,
              });
            fy += 15;
          });
        }

        const box1Y = y0 + 98;
        drawInfoBox(box1Y, 55, "CUSTOMER DETAILS", [
          ["Customer Name", challan.customer_name || challan.customerName],
          ["Address", challan.address],
        ]);

        const box2Y = box1Y + 63;
        drawInfoBox(box2Y, 70, "CHALLAN DETAILS", [
          ["Challan No.", challan.challan_no || challan.challanNo],
          ["Call ID", challan.call_id || challan.callId],
          ["POE.No", challan.poe_no || challan.poeNo],
        ]);

        // MATERIAL HEADING
        const headingY = box2Y + 80;
        doc.roundedRect(innerX, headingY, innerW, 21, 3).fill(teal);
        doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#FFFFFF")
          .text("MATERIAL DETAILS", innerX + 8, headingY + 6, { lineBreak: false });

        // TABLE COLUMNS (total = innerW)
        const cw = [36, innerW - 36 - 45 - 65 - 80, 45, 65, 80];
        let cx = innerX;
        const titles = ["Sr.", "Material", "Qty", "Rate", "Amount"];
        const columns = cw.map((w, i) => {
          const col = { title: titles[i], x: cx, width: w };
          cx += w;
          return col;
        });

        const tableY = headingY + 21;
        const headerHeight = 22;

        columns.forEach((col) => {
          doc.rect(col.x, tableY, col.width, headerHeight)
            .lineWidth(0.6).fillAndStroke(lightBlue, border);
          doc.font("Helvetica-Bold").fontSize(8.5).fillColor(blue)
            .text(col.title, col.x + 2, tableY + 7, {
              width: col.width - 4, align: "center", lineBreak: false,
            });
        });

        // ROWS
        const rowItems = materials.length > 0
          ? materials
          : [{ material: "No materials", qty: "", rate: 0, amount: 0 }];

        const footerY = y0 + copyH - 26;
        const availableH = footerY - (tableY + headerHeight) - 48;
        const rowHeight = Math.max(12, Math.min(24, availableH / rowItems.length));
        const fontSize = Math.max(6, Math.min(9, rowHeight * 0.45));

        let total = 0;

        rowItems.forEach((item, index) => {
          const qty = Number(item.qty || 0);
          const rate = Number(item.rate || 0);
          const amount = Number(item.amount !== undefined ? item.amount : qty * rate);
          total += amount;

          const values = [
            String(index + 1),
            safe(item.material),
            safe(item.qty),
            rate.toFixed(2),
            amount.toFixed(2),
          ];

          const rowY = tableY + headerHeight + index * rowHeight;

          columns.forEach((col, i) => {
            doc.rect(col.x, rowY, col.width, rowHeight)
              .lineWidth(0.6).stroke(border);
            doc.font("Helvetica").fontSize(fontSize).fillColor(text)
              .text(values[i], col.x + 3, rowY + (rowHeight - fontSize) / 2, {
                width: col.width - 6,
                height: rowHeight,
                align: i === 1 ? "left" : "center",
                ellipsis: true,
                lineBreak: false,
              });
          });
        });

        // TOTAL
        const savedTotal = Number(challan.total_amount);
        const finalTotal = Number.isFinite(savedTotal) ? savedTotal : total;
        const totalY = tableY + headerHeight + rowItems.length * rowHeight + 8;

        doc.roundedRect(innerX + innerW - 180, totalY, 180, 28, 4)
          .lineWidth(0.8).fillAndStroke(lightBlue, teal);
        doc.font("Helvetica-Bold").fontSize(11).fillColor(blue)
          .text("TOTAL: Rs. " + finalTotal.toFixed(2),
            innerX + innerW - 180, totalY + 9,
            { width: 180, align: "center", lineBreak: false });

        // FOOTER
        doc.font("Helvetica-Bold").fontSize(8.5).fillColor(blue)
         .text(companyName + " | DELIVERY CHALLAN", innerX, footerY, {
  width: innerW,
  align: "center",
  lineBreak: false,
});
      }

      // LEFT: OFFICE COPY, RIGHT: CUSTOMER COPY
      drawChallanCopy(margin, "Original");
      drawChallanCopy(margin + copyW + gap, "Duplicate");

      // VERTICAL CUTTING LINE (bich me)
      const midX = margin + copyW + gap / 2;
      doc.save();
      doc.strokeColor("#888888").lineWidth(0.8).dash(4, { space: 4 })
        .moveTo(midX, topY).lineTo(midX, topY + copyH).stroke();
      doc.undash();
      doc.restore();

      doc.end();

      stream.on("finish", () => resolve(filePath));
      stream.on("error", reject);
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { generateChallanPDF };