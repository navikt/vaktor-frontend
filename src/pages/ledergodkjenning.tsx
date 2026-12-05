import type { NextPage } from 'next'
import moment from 'moment'
import 'moment/locale/nb'
import AdminLeder from '../components/Ledergodkjenning'
import { useAuth } from '../context/AuthContext'
import { hasAnyRole, ADMIN_ROLES } from '../utils/roles'

const Home: NextPage = () => {
    const { user } = useAuth()

    moment.locale('nb')

    const hasAccess = hasAnyRole(user, [...ADMIN_ROLES, 'vaktsjef', 'leveranseleder', 'personalleder'])

    if (hasAccess) {
        return (
            <div className="Container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
                <div style={{ width: '100%' }}>
                    <AdminLeder />
                </div>
            </div>
        )
    }

    return <div>Du har ikke tilgang hit!</div>
}

export default Home
