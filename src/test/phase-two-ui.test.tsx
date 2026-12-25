import {fireEvent,render,screen} from '@testing-library/react';
import {beforeEach,describe,it,expect,vi} from 'vitest';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ProfileEditor} from '@/components/ProfileEditor';
import {emptyProfile} from '@/lib/phase-two';
vi.mock('@tanstack/react-start',()=>({useServerFn:(f:unknown)=>f}));
vi.mock('@/lib/profile.functions',()=>({getProfile:vi.fn(),getSkills:vi.fn(),uploadCv:vi.fn(),extractCv:vi.fn(),saveProfile:vi.fn()}));
const renderProfile=()=>{const qc=new QueryClient();qc.setQueryData(['profile'],{profile:emptyProfile(),version:'2026-12-23T00:00:00Z',resume:null});qc.setQueryData(['skills'],[]);return render(<QueryClientProvider client={qc}><ProfileEditor/></QueryClientProvider>);};
describe('Mandatory profile review',()=>{beforeEach(()=>vi.clearAllMocks());it('requires confirmation and invalidates it after editing',()=>{renderProfile();const save=screen.getByRole('button',{name:'Save reviewed profile'});expect(save).toBeDisabled();fireEvent.click(screen.getByLabelText('I have reviewed and corrected all my profile details.'));expect(save).toBeEnabled();fireEvent.change(screen.getByLabelText('Professional headline'),{target:{value:'Financial analyst'}});expect(save).toBeDisabled();});});
