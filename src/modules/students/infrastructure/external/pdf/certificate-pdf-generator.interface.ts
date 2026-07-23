export const CERTIFICATE_PDF_GENERATOR = Symbol('CERTIFICATE_PDF_GENERATOR');

export interface CertificatePdfInput {
  studentName: string;
  courseTitle: string;
  verificationCode: string;
  issuedAt: Date;
}

export interface ICertificatePdfGenerator {
  generate(input: CertificatePdfInput): Promise<Buffer>;
}
