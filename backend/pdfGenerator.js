const path = require("path");
const PDFDocument = require("pdfkit");
const fs = require("fs");
const styles = require("./pdfStyles");

function generateReportPDF(reportData, filePath) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 10, bottom: 10, left: 25, right: 25 },
        bufferPages: true,
      });

      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      const C = styles.colors;
      const PAGE_WIDTH = 535;
      const LEFT = 30;

      const safe = (value) =>
        value === undefined || value === null || value === ""
          ? "—"
          : String(value);

      const logoPath = path.join(
        __dirname,
        "..",
        "public",
        "intense-logo.png"
      );

      function drawOneReport(offsetY) {
  const scale = 0.8;   // आधी 0.86 होतं
  const scaledWidth = PAGE_WIDTH * scale;
  const translateX = (595.28 - scaledWidth) / 2 - LEFT * scale;

        doc.save();
        doc.translate(translateX, offsetY);
        doc.scale(scale);

        function sectionHeading(title, y) {
          doc.rect(LEFT, y, PAGE_WIDTH, 19)
            .fillAndStroke(C.secondary, C.border);

          doc.fillColor(C.primary)
            .font("Helvetica-Bold")
            .fontSize(9)
            .text(title, LEFT + 8, y + 5);

          return y + 19;
        }

        function fieldBox(label, value, x, y, width, height = 34, padX = 6) {
          doc.rect(x, y, width, height)
            .lineWidth(0.6)
            .stroke(C.border);

          doc.font("Helvetica")
            .fontSize(7)
            .fillColor(C.primary)
            .text(label, x + padX, y + 4, {
              width: width - padX - 6,
            });

          doc.font("Helvetica-Bold")
            .fontSize(8)
            .fillColor(C.text)
            .text(safe(value), x + padX, y + 16, {
              width: width - padX - 6,
              height: height - 18,
              ellipsis: true,
            });
        }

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

        // 1. COMPANY HEADER

        let y = 25;

        doc.roundedRect(LEFT, y, PAGE_WIDTH, 76, 7)
          .lineWidth(1)
          .stroke(C.border);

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

        // 2. CUSTOMER DETAILS

        y = sectionHeading("Customer Details", y);

        const gap = 5;
        const col2 = (PAGE_WIDTH - gap) / 2;

        const customerFields = [
          ["Customer Name *", reportData.customer],
          ["Department *", reportData.department],
          ["Address *", reportData.address],
          ["Call ID", reportData.callId],
          ["Attempt No.", reportData.attemptNo],
        [
  "Call Type",
  reportData.callType === "Installation"
    ? "C"
    : reportData.callType === "Breakdown"
    ? "A"
    : reportData.callType === "Preventive Maintenance"
    ? "W"
    : reportData.callType
],
          ["Reported By", reportData.reportedBy],
          ["Date *", reportData.date],
          ["Communication On", reportData.commOn],
        ];

        customerFields.forEach(([label, value], index) => {
          const row = Math.floor(index / 2);
          const col = index % 2;
          const x = LEFT + col * (col2 + gap);
          const boxY = y + row * 30;

          // index 0 = Customer Name, thoda left la (padX = 2)
          fieldBox(label, value, x, boxY, col2, 30, index === 0 ? 2 : 6);
        });

        y += Math.ceil(customerFields.length / 2) * 30 + 5;

        // 3. PROBLEM AND OBSERVATION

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

        // 4. SERVICE DETAILS

        y = sectionHeading("Service Details", y);

        const serviceFields = [
          ["Engineer Name", reportData.engineer],
          ["Status *", reportData.status],
          ["In Time *", reportData.inTime],
          ["Out Time", reportData.outTime],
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

        // 5. CUSTOMER SIGNATURE ONLY

        const signatureWidth = PAGE_WIDTH;
        const signatureHeight = 50;

        doc.rect(LEFT, y, signatureWidth, signatureHeight)
          .lineWidth(0.6)
          .stroke(C.border);

        if (
          typeof reportData.customerSignature === "string" &&
          reportData.customerSignature.startsWith("data:image/png;base64,")
        ) {
          const base64Data = reportData.customerSignature.replace(
            /^data:image\/png;base64,/,
            ""
          );

          try {
            // signature "Customer Signature" label chya barobar war (right side)
            doc.image(Buffer.from(base64Data, "base64"), LEFT + 305, y + 4, {
              fit: [220, 30],
              align: "right",
              valign: "bottom",
            });
          } catch (e) {
            // invalid signature image asel tar PDF fail honar nahi
          }
        }

        doc.font("Helvetica-Bold")
          .fontSize(8)
          .fillColor(C.primary)
          .text("Customer Signature", LEFT + 5, y + 38, {
            width: signatureWidth - 15,
            align: "right",
          });

        y += signatureHeight;

        // 6. FOOTER

        doc.font("Helvetica")
          .fontSize(7)
          .fillColor(C.text)
          .text(
            "INTENSE TECHNOLOGIES | SERVICE REPORT",
            LEFT,
            y + 7,
            { width: PAGE_WIDTH, align: "center" }
          );

        doc.restore();
      }

      // FIRST COPY - TOP HALF
      drawOneReport(0);

      // SECOND COPY - BOTTOM HALF
      drawOneReport(420.95);

      doc.end();

      stream.on("finish", () => resolve(filePath));
      stream.on("error", reject);
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { generateReportPDF };