import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { RequestPresignedUrlDto } from '../../application/dto/request-presigned-url.dto';
import { PresignedUrlResponseDto } from '../../application/dto/presigned-url-response.dto';
import { AssetResponseDto } from '../../application/dto/asset-response.dto';
import { UploadStatusResponseDto } from '../../application/dto/upload-status-response.dto';
import { PresignedUrlService } from '../../application/services/presigned-url.service';
import { UploadCompletionService } from '../../application/services/upload-completion.service';
import { UploadStatusService } from '../../application/services/upload-status.service';

@ApiTags('uploads')
@Controller('uploads')
export class UploadsController {
  constructor(
    private readonly presignedUrlService: PresignedUrlService,
    private readonly uploadCompletionService: UploadCompletionService,
    private readonly uploadStatusService: UploadStatusService,
  ) {}

  @Post('presigned-url')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'Issue a presigned S3 PUT URL for a new asset; validates size/type before issuing',
  })
  @ApiResponse({ status: 201, type: PresignedUrlResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this lesson' })
  @ApiResponse({
    status: 422,
    description: 'Disallowed mimeType or sizeBytes too large',
  })
  requestPresignedUrl(
    @CurrentUser() user: JwtPayload,
    @Body() dto: RequestPresignedUrlDto,
  ): Promise<PresignedUrlResponseDto> {
    return this.presignedUrlService.requestPresignedUrl(user.sub, dto);
  }

  @Post(':assetId/complete')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'Confirm the direct-to-S3 upload finished; enqueues a TranscodeJob if type=VIDEO',
  })
  @ApiResponse({ status: 200, type: AssetResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this asset' })
  @ApiResponse({ status: 409, description: 'Upload already completed' })
  complete(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<AssetResponseDto> {
    return this.uploadCompletionService.complete(assetId, user.sub);
  }

  @Get(':assetId/status')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({ summary: 'Poll Asset.status / TranscodeJob.status' })
  @ApiResponse({ status: 200, type: UploadStatusResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this asset' })
  @ApiResponse({ status: 404, description: 'Asset not found' })
  getStatus(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<UploadStatusResponseDto> {
    return this.uploadStatusService.getStatus(assetId, user.sub);
  }
}
