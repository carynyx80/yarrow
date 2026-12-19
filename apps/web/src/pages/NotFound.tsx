import { Link } from "react-router-dom";
import { PageHeader, Button } from "../components/ui";
export default function NotFound() {
  return <div><PageHeader eyebrow="404" title="Nothing here">That page does not exist, or is not live yet.</PageHeader><Link to="/"><Button variant="ghost">Go home</Button></Link></div>;
}
