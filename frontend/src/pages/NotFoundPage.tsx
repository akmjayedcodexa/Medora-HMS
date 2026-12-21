import { Box, Button, Card, Typography } from '@mui/material';
import { ArrowLeft, Compass } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { MedoraMark } from '../components/brand/MedoraBrand';
import { useDocumentTitle } from '../hooks';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <Box className="page-enter" sx={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
      <Card sx={{ maxWidth: 500, width: '100%', textAlign: 'center', px: { xs: 3, sm: 5 }, py: { xs: 4, sm: 5.5 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
          <MedoraMark size={46} />
        </Box>
        <Typography variant="overline" sx={{ color: 'secondary.dark', display: 'block', mb: 0.75 }}>
          Error 404
        </Typography>
        <Typography variant="h3" component="h1" sx={{ mb: 1.25 }}>
          This page could not be found
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3, lineHeight: 1.7 }}>
          The address may be incorrect, or the record may have moved. Use the navigation to return to a working part of Medora HMS.
        </Typography>
        <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1.25, flexWrap: 'wrap' }}>
          <Button component={RouterLink} to="/" variant="contained" startIcon={<Compass size={15} />}>
            Go to dashboard
          </Button>
          <Button component={RouterLink} to="/appointments" variant="outlined" startIcon={<ArrowLeft size={15} />}>
            Open appointments
          </Button>
        </Box>
      </Card>
    </Box>
  );
}
