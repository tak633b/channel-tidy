import { Navigate, Route, Routes } from "react-router-dom";
import Channels from "./pages/Channels";
import Login from "./pages/Login";

export default function App() {
	return (
		<Routes>
			<Route path="/" element={<Navigate to="/channels" replace />} />
			<Route path="/login" element={<Login />} />
			<Route path="/channels" element={<Channels />} />
			<Route path="*" element={<Navigate to="/channels" replace />} />
		</Routes>
	);
}
