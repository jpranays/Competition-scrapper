import { Link } from 'react-router';
import { Button } from '../components/ui/button';
import { EmptyState } from '../components/ui/feedback';

export function NotFoundPage() {
  return (
    <EmptyState title="Page not found" action={<Button asChild variant="secondary"><Link to="/">Go to Today</Link></Button>}>
      The address may be mistyped, or the page has moved.
    </EmptyState>
  );
}
