export const metadata = {
  title: "Vouch",
  description: "Voice-first fitness streak app with buddy dares.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "2rem", background: "#0f172a", color: "#f8fafc" }}>
        {children}
      </body>
    </html>
  );
}