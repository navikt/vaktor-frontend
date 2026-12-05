import type { NextPage } from 'next'
import moment from 'moment'
import 'moment/locale/nb'
import Vaktperioder from '../components/Vaktperioder'
import { useAuth } from '../context/AuthContext'
import { hasAnyRole, ADMIN_ROLES } from '../utils/roles'

const Home: NextPage = () => {
    const { user } = useAuth()

    moment.locale('nb')

    const hasAccess = hasAnyRole(user, [...ADMIN_ROLES, 'vaktsjef', 'leveranseleder'])

    if (hasAccess) {
        return (
            <div className="Container" style={{ width: '100%' }}>
                <Vaktperioder />
            </div>
        )
    }

    return <div>Du har ikke tilgang hit!</div>
}

export default Home
