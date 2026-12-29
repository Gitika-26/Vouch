import BusyBar from "./components/BusyBar";
import "./globals.css";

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
      <body style={{ margin: 0 }}>
        <BusyBar />
        {children}
      </body>
    </html>
  );
}