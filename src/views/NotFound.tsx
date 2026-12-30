import { Link } from 'react-router-dom';
import { Empty } from '../components/ui';

export default function NotFound() {
  return (
    <div className="page">
      <Empty title="This station is not on the map">
        <p>The page you asked for does not exist.</p>
        <Link to="/" className="btn btn-sm">
          Back to the network
        </Link>
      </Empty>
    </div>
  );
}
