import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { DEVICE_HEADER, writeContext } from '../common/device';
import { DeviceAccess } from '../common/device-access.decorator';
import { RecordsService } from '../records/records.service';
import {
  AccountDto,
  AccountInputDto,
  AccountPatchDto,
  CategoryDto,
  CategoryInputDto,
  CategoryPatchDto,
  CategoryRuleDto,
  CategoryRuleInputDto,
  CategoryRulePatchDto,
} from './dto';

@ApiTags('accounts')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  @ApiOkResponse({ type: [AccountDto] })
  list(@CurrentUser() user: AuthUser) {
    return this.records.list(user.id, 'account');
  }

  @Post()
  @ApiCreatedResponse({ type: AccountDto })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: AccountInputDto,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.create(user.id, 'account', body, writeContext(device));
  }

  @Get(':id')
  @ApiOkResponse({ type: AccountDto })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.get(user.id, 'account', id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AccountDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AccountPatchDto,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.update(user.id, 'account', id, body, writeContext(device));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.remove(user.id, 'account', id, writeContext(device));
  }
}

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  @ApiOkResponse({ type: [CategoryDto] })
  list(@CurrentUser() user: AuthUser) {
    return this.records.list(user.id, 'category');
  }

  /** The categories shown as action buttons on the "What type of payment?" notification. */
  @DeviceAccess()
  @Get('quick-picks')
  @ApiOkResponse({ type: [CategoryDto] })
  async quickPicks(@CurrentUser() user: AuthUser) {
    const all = (await this.records.list(user.id, 'category')) as { quickPick: boolean }[];
    return all.filter((category) => category.quickPick);
  }

  /** Every category a payment can be filed under, for the phone's "more categories" list. */
  @DeviceAccess()
  @Get('for-expenses')
  async forExpenses(@CurrentUser() user: AuthUser) {
    const all = (await this.records.list(user.id, 'category')) as {
      id: string;
      name: string;
      kind: string;
      parentId: string | null;
      sortOrder: number;
    }[];
    const items = all
      .filter((category) => category.kind !== 'INCOME')
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map(({ id, name, parentId }) => ({ id, name, parentId }));
    return { items };
  }

  /** The categories money received can be filed under (salary, freelance, from a family member...). */
  @DeviceAccess()
  @Get('for-income')
  async forIncome(@CurrentUser() user: AuthUser) {
    const all = (await this.records.list(user.id, 'category')) as {
      id: string;
      name: string;
      kind: string;
      parentId: string | null;
      sortOrder: number;
    }[];
    const parents = new Set(all.map((c) => c.parentId).filter(Boolean));
    const items = all
      .filter((c) => (c.kind === 'INCOME' || c.kind === 'BOTH') && !parents.has(c.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map(({ id, name, parentId }) => ({ id, name, parentId }));
    return { items };
  }

  /**
   * A category the person types on the phone while filing a payment. It is an expense category (or an
   * income one, for money received) with no notification button; adding a name that already exists
   * returns the existing one.
   */
  @DeviceAccess()
  @Post('from-phone')
  async fromPhone(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    const parsed = phoneCategory.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Give the category a name.');
    const { name, kind } = parsed.data;
    const all = (await this.records.list(user.id, 'category')) as {
      id: string;
      name: string;
      kind: string;
      parentId: string | null;
      sortOrder: number;
    }[];
    const isIncome = kind === 'INCOME';
    // a name is the same category only among its own kind: "Gift" can be both spending and income
    const same = all.find(
      (c) =>
        (isIncome ? c.kind !== 'EXPENSE' : c.kind !== 'INCOME') &&
        c.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (same) return { id: same.id, name: same.name };
    // new income categories sit under the "Income" group, like the ones that come with the app
    const group = isIncome
      ? all.find((c) => c.kind === 'INCOME' && c.parentId === null && c.name === 'Income')
      : undefined;
    const created = (await this.records.create(
      user.id,
      'category',
      {
        name,
        kind,
        parentId: group?.id,
        sortOrder: all.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1,
        quickPick: false,
      },
      writeContext(device),
    )) as { id: string; name: string };
    return { id: created.id, name: created.name };
  }

  @Post()
  @ApiCreatedResponse({ type: CategoryDto })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CategoryInputDto,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.create(user.id, 'category', body, writeContext(device));
  }

  @Get(':id')
  @ApiOkResponse({ type: CategoryDto })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.get(user.id, 'category', id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: CategoryDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CategoryPatchDto,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.update(user.id, 'category', id, body, writeContext(device));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.remove(user.id, 'category', id, writeContext(device));
  }
}

@ApiTags('rules')
@ApiBearerAuth()
@Controller('rules')
export class RulesController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  @ApiOkResponse({ type: [CategoryRuleDto] })
  list(@CurrentUser() user: AuthUser) {
    return this.records.list(user.id, 'categoryRule');
  }

  @Post()
  @ApiCreatedResponse({ type: CategoryRuleDto })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CategoryRuleInputDto,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.create(user.id, 'categoryRule', body, writeContext(device));
  }

  @Patch(':id')
  @ApiOkResponse({ type: CategoryRuleDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CategoryRulePatchDto,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.update(user.id, 'categoryRule', id, body, writeContext(device));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(DEVICE_HEADER) device?: string,
  ) {
    return this.records.remove(user.id, 'categoryRule', id, writeContext(device));
  }
}

const phoneCategory = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(['EXPENSE', 'INCOME']).default('EXPENSE'),
});

const auditQuery = z.object({
  entity: z.string().max(40).optional(),
  entityId: z.string().uuid().optional(),
});

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** Edit history of financial records, including versions that lost a sync conflict. */
  @Get()
  history(@CurrentUser() user: AuthUser, @Query() query: Record<string, string>) {
    const { entity, entityId } = auditQuery.parse(query);
    return this.audit.history(user.id, entity, entityId);
  }
}
