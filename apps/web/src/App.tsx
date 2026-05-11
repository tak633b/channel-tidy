import { Navigate, Route, Routes } from "react-router-dom";
import Channels from "./pages/Channels";
import Import from "./pages/Import";
import LlmSettings from "./pages/LlmSettings";
import Login from "./pages/Login";
import Suggestions from "./pages/Suggestions";

export default function App() {
	return (
		<Routes>
			<Route path="/" element={<Navigate to="/channels" replace />} />
			<Route path="/login" element={<Login />} />
			<Route path="/channels" element={<Channels />} />
			<Route path="/suggestions" element={<Suggestions />} />
			<Route path="/import" element={<Import />} />
			<Route path="/settings/llm" element={<LlmSettings />} />
			<Route path="*" element={<Navigate to="/channels" replace />} />
		</Routes>
	);
}
