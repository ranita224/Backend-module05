import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { Role } from '../auth/enums/role.enum.js';
import { Paginated, toPage } from '../common/pagination.js';
import { isUniqueViolation } from '../database/pg-errors.js';
import { PublicUser, User, toPublicUser } from './user.entity.js';

/** User data lives in PostgreSQL (table `users`); emails are unique at the database level. */
@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User) private readonly repo: Repository<User>,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.repo.findOneBy({ email });
  }

  findById(id: string): Promise<User | null> {
    return this.repo.findOneBy({ id });
  }

  async getPublicById(id: string): Promise<PublicUser> {
    const user = await this.repo.findOneBy({ id });
    if (!user) throw new NotFoundException('User not found');
    return toPublicUser(user);
  }

  async create(data: {
    email: string;
    fullName: string;
    passwordHash: string;
  }): Promise<User> {
    try {
      // New accounts are ALWAYS students. Only an admin can promote (see updateRole).
      return await this.repo.save(
        this.repo.create({
          id: randomUUID(),
          email: data.email,
          fullName: data.fullName,
          role: Role.STUDENT,
          passwordHash: data.passwordHash,
          refreshTokenHash: null,
        }),
      );
    } catch (error) {
      // Two simultaneous sign-ups with the same email: the UNIQUE constraint lets only one win.
      if (isUniqueViolation(error))
        throw new ConflictException('Email already registered');
      throw error;
    }
  }

  async setRefreshTokenHash(id: string, hash: string | null): Promise<void> {
    await this.repo.update({ id }, { refreshTokenHash: hash });
  }

  async list(page: number, limit: number): Promise<Paginated<PublicUser>> {
    const [users, total] = await this.repo.findAndCount({
      order: { createdAt: 'ASC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return toPage(users.map(toPublicUser), total, page, limit);
  }

  async updateRole(
    targetId: string,
    role: Role,
    actingAdminId: string,
  ): Promise<PublicUser> {
    if (targetId === actingAdminId) {
      throw new ConflictException('You cannot change your own role');
    }
    const user = await this.repo.findOneBy({ id: targetId });
    if (!user) throw new NotFoundException('User not found');
    user.role = role;
    await this.repo.save(user);
    this.logger.log(
      `Role of user ${targetId} changed to ${role} by ${actingAdminId}`,
    );
    return toPublicUser(user);
  }
}
