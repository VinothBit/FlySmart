import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import LandingPage from '../pages/LandingPage';
import FlightSearchForm from '../components/FlightSearchForm';
import FlightCard from '../components/FlightCard';

function renderWithProviders(ui) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>{ui}</AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('FlySmart Frontend Components', () => {
  it('renders LandingPage hero and price tracking spotlight', () => {
    renderWithProviders(<LandingPage />);
    expect(screen.getByText(/Never Overpay/i)).toBeInTheDocument();
    expect(screen.getByText(/Intelligent Price Alert Engine/i)).toBeInTheDocument();
    expect(screen.getByText(/Trending Flight Deals/i)).toBeInTheDocument();
  });

  it('validates same origin and destination in FlightSearchForm', () => {
    renderWithProviders(<FlightSearchForm initialValues={{ origin: 'MAA', destination: 'MAA' }} />);
    const submitBtn = screen.getByRole('button', { name: /Search Flights/i });
    fireEvent.click(submitBtn);
    expect(
      screen.getByText(/Origin and destination airports cannot be the same/i)
    ).toBeInTheDocument();
  });

  it('renders FlightCard details and Track Price action', () => {
    const mockFlight = {
      provider_offer_id: 'mock_off_1',
      airline: 'IndiGo',
      airline_code: '6E',
      flight_number: '6E-312',
      origin: 'MAA',
      destination: 'DEL',
      departure_time: '2027-01-15T08:30:00Z',
      arrival_time: '2027-01-15T11:15:00Z',
      duration_minutes: 165,
      stops: 0,
      cabin_class: 'economy',
      price: 4900,
      currency: 'INR',
      is_mock: true,
    };

    renderWithProviders(<FlightCard flight={mockFlight} onTrackPrice={() => {}} />);
    expect(screen.getByText('IndiGo')).toBeInTheDocument();
    expect(screen.getByText('Non-stop')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Track Price/i })).toBeInTheDocument();
  });
});
