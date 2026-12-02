const path = require("path");
const PDFDocument = require("pdfkit");
const fs = require("fs");
const styles = require("./pdfStyles");

function generateReportPDF(reportData, filePath) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 25, bottom: 25, left: 30, right: 30 },
        bufferPages: true,
      });

      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      const C = styles.colors;
      const PAGE_WIDTH = 535;
      const LEFT = 30;
      const RIGHT = LEFT + PAGE_WIDTH;

      const safe = (value) =>
        value === undefined || value === null || value === ""
          ? "—"
          : String(value);
          

      // Section heading
      function sectionHeading(title, y) {
        doc.rect(LEFT, y, PAGE_WIDTH, 19)
          .fillAndStroke(C.secondary, C.border);

        doc.fillColor(C.primary)
          .font("Helvetica-Bold")
          .fontSize(9)
          .text(title, LEFT + 8, y + 5);

        return y + 19;
      }

      // Field box
      function fieldBox(label, value, x, y, width, height = 34) {
        doc.rect(x, y, width, height)
          .lineWidth(0.6)
          .stroke(C.border);

        doc.font("Helvetica")
          .fontSize(7)
          .fillColor(C.primary)
          .text(label, x + 6, y + 4, {
            width: width - 12,
          });

        doc.font("Helvetica-Bold")
          .fontSize(8)
          .fillColor(C.text)
          .text(safe(value), x + 6, y + 16, {
            width: width - 12,
            height: height - 18,
            ellipsis: true,
          });
      }

      // Large text box
      function largeBox(label, value, y, height = 42) {
        doc.rect(LEFT, y, PAGE_WIDTH, height)
          .lineWidth(0.6)
          .stroke(C.border);

        doc.font("Helvetica")
          .fontSize(7)
          .fillColor(C.primary)
          .text(label, LEFT + 7, y + 5);

        doc.font("Helvetica")
          .fontSize(8)
          .fillColor(C.text)
          .text(safe(value), LEFT + 7, y + 17, {
            width: PAGE_WIDTH - 14,
            height: height - 20,
            ellipsis: true,
          });

        return y + height;
      }

      // ------------------------------------------------
      // 1. COMPANY HEADER
      // ------------------------------------------------

      let y = 25;

      doc.roundedRect(LEFT, y, PAGE_WIDTH, 76, 7)
      .lineWidth(1)
      .stroke(C.border);

 
// Company Logo
const logoPath = path.join(__dirname, "..", "public", "intense-logo.png");

if (fs.existsSync(logoPath)) {
  doc.image(logoPath, LEFT + 8, y + 5, {
    fit: [65, 56],
  });
}

      doc.font("Helvetica-Bold")
        .fontSize(15)
        .fillColor(C.primary)
        .text(
  safe(reportData.company || "INTENSE TECHNOLOGIES").toUpperCase(),
  105,
  y + 7,
  {
    width: 450,
    align: "center",
  }
);

      doc.font("Helvetica")
        .fontSize(7)
        .fillColor(C.text)
        .text(
          "Cell: 8083272272 | Email: mail.intensegroup@gmail.com",
          105,
          y + 27,
          { width: 450, align: "center" }
        );

      doc.font("Helvetica-Bold")
        .fontSize(9)
      .text(
  safe(reportData.company || "INTENSE TECHNOLOGIES"),
  105,
  y + 39,
  { width: 450, align: "center" }
);

      doc.roundedRect(LEFT + 100, y + 53, 425, 17, 4)
        .lineWidth(0.8)
        .stroke(C.primary);

      doc.font("Helvetica-Bold")
        .fontSize(9)
        .fillColor(C.primary)
        .text(safe(reportData.reportNo), LEFT + 100, y + 57, {
          width: 425,
          align: "center",
        });

      y += 82;

      // ------------------------------------------------
      // 2. CUSTOMER DETAILS
      // ------------------------------------------------

      y = sectionHeading("Customer Details", y);

      const gap = 5;
      const col2 = (PAGE_WIDTH - gap) / 2;

      const customerFields = [
        ["Customer Name *", reportData.customer],
        ["Department *", reportData.department],
        ["Address *", reportData.address],
        ["Call ID", reportData.callId],
        ["Attempt No.", reportData.attemptNo],
        ["Call Type", reportData.callType],
        ["Reported By", reportData.reportedBy],
        ["Date *", reportData.date],
        ["Communication On", reportData.commOn],
      ];

      customerFields.forEach(([label, value], index) => {
        const row = Math.floor(index / 2);
        const col = index % 2;
        const x = LEFT + col * (col2 + gap);
        const boxY = y + row * 30;

        fieldBox(label, value, x, boxY, col2, 30);
      });

      y += Math.ceil(customerFields.length / 2) * 30 + 5;

      // ------------------------------------------------
      // 3. PROBLEM AND OBSERVATION
      // ------------------------------------------------

      y = largeBox(
        "Description / Problem *",
        reportData.problem,
        y,
        43
      );

      y = largeBox(
        "Observation *",
        reportData.observation,
        y,
        43
      );

      y += 5;

      

      // ------------------------------------------------
      // 5. SERVICE DETAILS
      // ------------------------------------------------

      y = sectionHeading("Service Details", y);

      const serviceFields = [
        ["Engineer Name", reportData.engineer],
        ["Status *", reportData.status],
        ["In Time *", reportData.inTime],
        ["Out Time ", reportData.outTime],
      ];

      const serviceWidth = PAGE_WIDTH / 4;

      serviceFields.forEach(([label, value], index) => {
        fieldBox(
          label,
          value,
          LEFT + index * serviceWidth,
          y,
          serviceWidth,
          36
        );
      });

      y += 41;

      // ------------------------------------------------
// 6. SIGNATURES - SINGLE LINE
// ------------------------------------------------

const signatureWidth = PAGE_WIDTH / 3;
const signatureHeight = 35;

const signatureItems = [
  { label: "Engineer Digital Signature *", value: reportData.engineerSignature },
  { label: "Customer Digital Signature *", value: reportData.customerSignature },
  { label: "Office Sign", value: reportData.officeSign },
];

signatureItems.forEach((item, index) => {
  const x = LEFT + index * signatureWidth;

  doc.rect(x, y, signatureWidth, signatureHeight)
    .lineWidth(0.6)
    .stroke(C.border);

  if (
    typeof item.value === "string" &&
    item.value.startsWith("data:image/png;base64,")
  ) {
    const base64Data = item.value.replace(
      /^data:image\/png;base64,/,
      ""
    );

    doc.image(Buffer.from(base64Data, "base64"), x + 5, y + 3, {
      fit: [signatureWidth - 10, 18],
      align: "center",
      valign: "center",
    });
  } else if (item.value) {
    doc.font("Helvetica").fontSize(8)
      .fillColor(C.text)
      .text(String(item.value), x + 5, y + 5, {
        width: signatureWidth - 10,
      });
  }

  doc.font("Helvetica").fontSize(7)
    .fillColor(C.primary)
    .text(item.label, x + 5, y + 25, {
      width: signatureWidth - 10,
    });
});

y += signatureHeight;

      // ------------------------------------------------
      // 7. FOOTER
      // ------------------------------------------------

      doc.font("Helvetica")
        .fontSize(7)
        .fillColor(C.text)
        .text(
          "INTENSE TECHNOLOGIES | SERVICE REPORT",
          LEFT,
          Math.min(y + 7, 805),
          { width: PAGE_WIDTH, align: "center" }
        );

      // Write PDF
      doc.end();

      stream.on("finish", () => resolve(filePath));
      stream.on("error", reject);

    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { generateReportPDF };
