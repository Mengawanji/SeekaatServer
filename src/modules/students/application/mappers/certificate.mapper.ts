import { plainToInstance } from 'class-transformer';
import {
  CertificateVerification,
  CertificateWithCourse,
} from '../../domain/repositories/certificate.repository.interface';
import { CertificateResponseDto } from '../dto/certificate-response.dto';
import { CertificateVerificationResponseDto } from '../dto/certificate-verification-response.dto';

export function toCertificateResponseDto(
  certificate: CertificateWithCourse,
): CertificateResponseDto {
  return plainToInstance(CertificateResponseDto, certificate, {
    excludeExtraneousValues: true,
  });
}

export function toCertificateVerificationResponseDto(
  verification: CertificateVerification,
): CertificateVerificationResponseDto {
  return new CertificateVerificationResponseDto(
    verification.verificationCode,
    verification.studentName,
    verification.courseTitle,
    verification.pdfUrl,
    verification.issuedAt,
  );
}
