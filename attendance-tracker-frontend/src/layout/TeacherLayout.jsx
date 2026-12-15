import { Outlet } from "react-router-dom";
import Navbar from "../pages/Navbar";
import Sidebar from "../components/Sidebar";
import { ThemeProvider } from "../context/ThemeContext";

function TeacherLayout() {
  return (
    <ThemeProvider>
      <div className="min-h-screen flex flex-col bg-[var(--bg)]">
        <Navbar />
        <div className="flex flex-1 min-w-0">
          <Sidebar />
          <main className="flex-1 min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </ThemeProvider>
  );
}

export default TeacherLayout;
