import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App.tsx";
import { AuthProvider } from "./auth/AuthContext.tsx";
import { RealtimeProvider } from "./realtime/RealtimeProvider.tsx";
import "./index.css";

const root = document.getElementById("root");

if (!root) {
	throw new Error("Root element was not found");
}

createRoot(root).render(
	<StrictMode>
		<BrowserRouter>
			<AuthProvider>
				<RealtimeProvider>
					<App />
				</RealtimeProvider>
			</AuthProvider>
		</BrowserRouter>
	</StrictMode>,
);
