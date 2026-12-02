import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Fraudwatch — Intelligence in every transaction",
  description:
    "Некоммерческая интерактивная антифрод-лаборатория. Синтетические транзакции, обученная модель и расследования.",
};
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
