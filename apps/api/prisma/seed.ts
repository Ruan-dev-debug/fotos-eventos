// Cria (ou promove) o primeiro administrador a partir do .env.
// Uso: npm run db:seed -w apps/api
import { getPrisma } from "../src/db.js";
import { hashPassword } from "../src/modules/auth/password.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME?.trim() || "Administrador";

if (!email || !password) {
  console.error("Defina ADMIN_EMAIL e ADMIN_PASSWORD no .env");
  process.exit(1);
}
if (password.length < 8) {
  console.error("ADMIN_PASSWORD precisa ter ao menos 8 caracteres");
  process.exit(1);
}

const prisma = getPrisma();

try {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    // Não troca a senha de uma conta existente; só garante o papel.
    await prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
    console.log(`Usuário ${email} agora é ADMIN (senha mantida).`);
  } else {
    await prisma.user.create({
      data: { name, email, passwordHash: await hashPassword(password), role: "ADMIN" },
    });
    console.log(`Administrador ${email} criado.`);
  }
} finally {
  await prisma.$disconnect();
}
