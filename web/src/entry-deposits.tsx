// imdusd.com/deposits (Deposits.tsx): a page of its own, outside the site's chrome and soft navigation, since X
// shows it inside a post.
import { createRoot } from "react-dom/client";
import { Deposits } from "./Deposits";
createRoot(document.getElementById("root")!).render(<Deposits />);
