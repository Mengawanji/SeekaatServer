import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { AppConfigService } from '../../../../../config/app-config.service';
import { IMailerService, SendMailInput } from './mailer.interface';

@Injectable()
export class NodemailerMailerService implements IMailerService {
  private readonly logger = new Logger(NodemailerMailerService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(appConfig: AppConfigService) {
    const smtp = appConfig.smtp;
    this.from = smtp.from;
    this.transporter = createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    });
  }

  async sendMail(input: SendMailInput): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    this.logger.log(`Sent "${input.subject}" to ${input.to}`);
  }
}
