import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  CertificatePdfInput,
  ICertificatePdfGenerator,
} from './certificate-pdf-generator.interface';

@Injectable()
export class PdfkitCertificatePdfGenerator implements ICertificatePdfGenerator {
  generate(input: CertificatePdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        layout: 'landscape',
        size: 'A4',
        margin: 50,
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(30).text('Certificate of Completion', { align: 'center' });
      doc.moveDown(1.5);
      doc.fontSize(16).text('This certifies that', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(26).text(input.studentName, { align: 'center' });
      doc.moveDown(0.5);
      doc
        .fontSize(16)
        .text('has successfully completed the course', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(22).text(input.courseTitle, { align: 'center' });
      doc.moveDown(2);
      doc
        .fontSize(11)
        .text(`Issued ${input.issuedAt.toDateString()}`, { align: 'center' });
      doc.text(`Verification code: ${input.verificationCode}`, {
        align: 'center',
      });

      doc.end();
    });
  }
}
