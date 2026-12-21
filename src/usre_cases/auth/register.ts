import bcrypt from "bcrypt";
import { AppError } from "../../errors/app-error.js";
import { UsersRepository } from "../../repositories/users.repository.js";
import { RegisterBody } from "../../schemas/auth.schemas.js";
import { generateSessionToken } from "../../utils/generate-session-token.js";

type RegisterInput = {
    data: RegisterBody;
};

function isUniqueViolation(error: unknown): boolean {
    if (typeof error !== "object" || error === null) {
        return false;
    }

    const candidate = error as { code?: string; cause?: unknown };
    if (candidate.code === "23505") {
        return true;
    }

    return isUniqueViolation(candidate.cause);
}

export class RegisterUseCase {
    constructor(private readonly usersRepository: UsersRepository) { }

    async execute({ data }: RegisterInput) {
        const existing = await this.usersRepository.findByEmail(data.email);

        if (existing) {
            throw new AppError(409, "CONFLICT", "Email already registered");
        }

        const passwordHash = await bcrypt.hash(data.password, 10);
        const token = generateSessionToken();

        try {
            const user = await this.usersRepository.create({
                name: data.name,
                email: data.email,
                password: passwordHash,
                token,
            });

            return {
                token,
                user,
            };
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new AppError(409, "CONFLICT", "Email already registered");
            }

            throw error;
        }
    }
}
