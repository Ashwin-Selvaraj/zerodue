import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { DEVICE_HEADER, writeContext } from '../common/device';
import { DeviceAccess } from '../common/device-access.decorator';
import { RecordsService } from '../records/records.service';

const chooseProject = z.object({
  projectId: z.string().uuid().nullable(),
  stage: z.string().trim().min(1).max(60).nullish(),
});

/** What the Android companion may do with projects: see the active ones and tag a payment. */
@ApiTags('phone')
@ApiBearerAuth()
@Controller('phone')
export class PhoneController {
  constructor(private readonly records: RecordsService) {}

  /** Active projects with their stage names, for the "which project?" choice on a payment. */
  @DeviceAccess()
  @Get('projects')
  @ApiOkResponse({ description: 'Active projects: id, name, kind and stage names' })
  async projects(@CurrentUser() user: AuthUser) {
    const all = (await this.records.list(user.id, 'project')) as {
      id: string;
      name: string;
      kind: string;
      status: string;
      stages: { name: string }[];
    }[];
    const items = all
      .filter((p) => p.status === 'ACTIVE')
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({ id: p.id, name: p.name, kind: p.kind, stages: p.stages.map((s) => s.name) }));
    return { items };
  }

  /** Puts a payment in a project (and stage), or takes it out with a null project. */
  @DeviceAccess()
  @Post('transactions/:id/project')
  @HttpCode(200)
  async tag(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    const parsed = chooseProject.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Choose a project or none.');
    const { projectId, stage } = parsed.data;
    await this.records.update(
      user.id,
      'transaction',
      id,
      { projectId, projectStage: projectId ? (stage ?? null) : null },
      { ...writeContext(device), deviceId: user.deviceId ?? null },
    );
    return { ok: true };
  }
}
